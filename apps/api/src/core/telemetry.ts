import { monitorEventLoopDelay } from 'node:perf_hooks'
import {
  ROOT_CONTEXT,
  SpanKind,
  SpanStatusCode,
  defaultTextMapGetter,
  defaultTextMapSetter,
  trace,
  type Counter,
  type Histogram,
  type Span,
  type Tracer,
} from '@opentelemetry/api'
import { W3CTraceContextPropagator } from '@opentelemetry/core'
import { PrometheusExporter } from '@opentelemetry/exporter-prometheus'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'
import { resourceFromAttributes } from '@opentelemetry/resources'
import { MeterProvider } from '@opentelemetry/sdk-metrics'
import {
  BatchSpanProcessor,
  ParentBasedSampler,
  TraceIdRatioBasedSampler,
  TracerProvider,
  type SpanExporter,
} from '@opentelemetry/sdk-trace'
import type { TelemetryConfig } from './config.js'
import { failure, log, requestScope } from './log.js'

/** Envuelve una llamada saliente. `headers` son las que hay que añadirle para continuar la traza. */
export type Observe = <Result>(
  target: string,
  work: (headers: Record<string, string>) => Promise<Result>,
  options?: { propagate?: boolean },
) => Promise<Result>

/** Sin observabilidad: la llamada se hace tal cual. Es el valor por defecto de los clientes. */
export const unobserved: Observe = (_target, work) => work({})

const seconds = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10]

/**
 * Métricas y trazas del proceso, con OpenTelemetry y sin estado global: cada aplicación tiene las
 * suyas. Las métricas se leen en formato Prometheus (`GET /metrics`); las trazas solo se envían
 * si hay un colector configurado (OTLP por HTTP).
 */
export class Telemetry {
  readonly prometheus = new PrometheusExporter({ preventServerStart: true, withoutTargetInfo: true })
  private readonly meters: MeterProvider
  private readonly traces?: TracerProvider
  private readonly tracer?: Tracer
  private readonly propagator = new W3CTraceContextPropagator()
  private readonly requests: Histogram
  private readonly calls: Histogram
  private readonly jobFailures: Counter
  private readonly loop = monitorEventLoopDelay({ resolution: 20 })

  constructor(config: TelemetryConfig, exporter?: SpanExporter) {
    const resource = resourceFromAttributes({ 'service.name': config.serviceName })
    this.meters = new MeterProvider({ resource, readers: [this.prometheus] })
    const meter = this.meters.getMeter('platform-api')
    this.requests = meter.createHistogram('http.server.request.duration', {
      description: 'Duración de las peticiones atendidas',
      unit: 's',
      advice: { explicitBucketBoundaries: seconds },
    })
    this.calls = meter.createHistogram('outbound.request.duration', {
      description: 'Duración de las llamadas a otros servicios',
      unit: 's',
      advice: { explicitBucketBoundaries: seconds },
    })
    this.jobFailures = meter.createCounter('job.failures', {
      description: 'Vueltas fallidas de los trabajos periódicos',
    })
    this.loop.enable()
    meter
      .createObservableGauge('nodejs.eventloop.delay.p99', { description: 'Retraso del bucle de eventos', unit: 's' })
      .addCallback(result => {
        result.observe(this.loop.percentile(99) / 1e9)
        this.loop.reset()
      })
    meter
      .createObservableGauge('process.memory.rss', { description: 'Memoria residente del proceso', unit: 'By' })
      .addCallback(result => result.observe(process.memoryUsage.rss()))

    const spans = exporter ?? (config.tracesUrl ? new OTLPTraceExporter({ url: config.tracesUrl }) : undefined)
    if (spans) {
      this.traces = new TracerProvider({
        resource,
        sampler: new ParentBasedSampler({ root: new TraceIdRatioBasedSampler(config.sampleRatio) }),
        spanProcessors: [new BatchSpanProcessor({ exporter: spans })],
      })
      this.tracer = this.traces.getTracer('platform-api')
    }
  }

  /** Empieza la traza de una petición, continuando la de quien llama si envía `traceparent`. */
  serverSpan(method: string, headers: Record<string, unknown>): Span | undefined {
    if (!this.tracer) return undefined
    const parent = this.propagator.extract(ROOT_CONTEXT, headers, defaultTextMapGetter)
    return this.tracer.startSpan(
      method,
      { kind: SpanKind.SERVER, attributes: { 'http.request.method': method } },
      parent,
    )
  }

  /** Cierra la petición: su duración por ruta y estado, y su traza. La ruta es el patrón, nunca la dirección real. */
  requestDone(span: Span | undefined, method: string, route: string, status: number, ms: number): void {
    this.requests.record(ms / 1000, {
      'http.request.method': method,
      'http.route': route,
      'http.response.status_code': status,
    })
    if (!span) return
    span.updateName(`${method} ${route}`)
    span.setAttributes({ 'http.route': route, 'http.response.status_code': status })
    if (status >= 500) span.setStatus({ code: SpanStatusCode.ERROR })
    span.end()
  }

  /**
   * Una llamada a otro servicio: mide su duración y su resultado y, si hay traza, le cuelga un tramo.
   * La traza solo se propaga a servicios propios (`propagate`), nunca a terceros.
   */
  observe: Observe = async (target, work, options) => {
    const started = performance.now()
    const parent = requestScope.getStore()?.span
    const span = this.tracer?.startSpan(
      target,
      { kind: SpanKind.CLIENT },
      parent ? trace.setSpan(ROOT_CONTEXT, parent) : ROOT_CONTEXT,
    )
    const headers: Record<string, string> = {}
    if (span && options?.propagate)
      this.propagator.inject(trace.setSpan(ROOT_CONTEXT, span), headers, defaultTextMapSetter)
    let outcome = 'ok'
    try {
      return await work(headers)
    } catch (error) {
      outcome = error instanceof Error && 'reason' in error ? String(error.reason) : 'error'
      span?.setStatus({ code: SpanStatusCode.ERROR, message: outcome })
      throw error
    } finally {
      this.calls.record((performance.now() - started) / 1000, { target, outcome })
      span?.end()
    }
  }

  /** Una vuelta de un trabajo periódico falló: queda escrito y contado; la siguiente lo reintenta. */
  jobFailed(job: string): (error: unknown) => void {
    return error => {
      this.jobFailures.add(1, { job })
      log().error({ job, ...failure(error) }, 'job failed')
    }
  }

  /** Envía ya las trazas terminadas, sin esperar al siguiente lote. */
  async flush(): Promise<void> {
    await this.traces?.forceFlush()
  }

  async shutdown(): Promise<void> {
    this.loop.disable()
    await Promise.allSettled([this.traces?.shutdown(), this.meters.shutdown()])
  }
}
