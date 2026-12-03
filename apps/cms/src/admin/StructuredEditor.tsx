'use client'

import React, { useEffect, useRef, useState } from 'react'
import { LexicalComposer } from '@payloadcms/richtext-lexical/lexical/react/LexicalComposer'
import { RichTextPlugin } from '@payloadcms/richtext-lexical/lexical/react/LexicalRichTextPlugin'
import { ContentEditable } from '@payloadcms/richtext-lexical/lexical/react/LexicalContentEditable'
import { HistoryPlugin } from '@payloadcms/richtext-lexical/lexical/react/LexicalHistoryPlugin'
import { ListPlugin } from '@payloadcms/richtext-lexical/lexical/react/LexicalListPlugin'
import { OnChangePlugin } from '@payloadcms/richtext-lexical/lexical/react/LexicalOnChangePlugin'
import { LexicalErrorBoundary } from '@payloadcms/richtext-lexical/lexical/react/LexicalErrorBoundary'
import { useLexicalComposerContext } from '@payloadcms/richtext-lexical/lexical/react/LexicalComposerContext'
import { $createHeadingNode, $createQuoteNode, HeadingNode, QuoteNode } from '@payloadcms/richtext-lexical/lexical/rich-text'
import { INSERT_ORDERED_LIST_COMMAND, INSERT_UNORDERED_LIST_COMMAND, ListNode, ListItemNode } from '@payloadcms/richtext-lexical/lexical/list'
import { $setBlocksType } from '@payloadcms/richtext-lexical/lexical/selection'
import { $createParagraphNode, $getSelection, $isRangeSelection, $isTextNode, FORMAT_TEXT_COMMAND, UNDO_COMMAND, REDO_COMMAND, type RangeSelection } from '@payloadcms/richtext-lexical/lexical'
import { $createLinkNode, $isLinkNode, LinkNode } from '@payloadcms/richtext-lexical/client'
import { snapshot } from './draftState'

export type Choices = Record<string, { id: number; title: string }[]> | undefined

/** Official Lexical plugins and Payload's native LinkNode; no HTML round trip or
 * independent document model. The adapter only routes changes to TER-9. */
export function StructuredEditor({ id, title, value, update, choices, readOnly }: {
  id: string; title: string; value: unknown; update: (value: unknown) => void; choices: Choices; readOnly: boolean
}) {
  return <div className="structured-editor" role="group" aria-label={title}>
    <p id={id + '-label'}>{title}</p>
    <LexicalComposer initialConfig={{ namespace: id, editable: !readOnly,
      nodes: [HeadingNode, QuoteNode, ListNode, ListItemNode, LinkNode],
      editorState: value ? JSON.stringify(value) : undefined,
      theme: { text: { bold: 'editor-bold', italic: 'editor-italic' }, link: 'editor-link' },
      onError: error => { throw error },
    }}>
      <EditorControls id={id} value={value} choices={choices} readOnly={readOnly} />
      <HistoryPlugin /><ListPlugin />
      <OnChangePlugin ignoreSelectionChange onChange={state => update(state.toJSON())} />
    </LexicalComposer>
  </div>
}

function EditorControls({ id, value, choices, readOnly }: { id: string; value: unknown; choices: Choices; readOnly: boolean }) {
  const [editor] = useLexicalComposerContext()
  const [target, setTarget] = useState(''), [message, setMessage] = useState('')
  const [formats, setFormats] = useState({ bold: false, italic: false })
  const selection = useRef<RangeSelection | null>(null)
  useEffect(() => editor.registerUpdateListener(({ editorState }) => {
    editorState.read(() => {
      const next = $getSelection()
      if ($isRangeSelection(next)) {
        selection.current = next.clone()
        const active = { bold: next.hasFormat('bold'), italic: next.hasFormat('italic') }
        setFormats(previous => previous.bold === active.bold && previous.italic === active.italic ? previous : active)
      }
    })
  }), [editor])
  useEffect(() => { editor.setEditable(!readOnly) }, [editor, readOnly])
  useEffect(() => {
    if (value && snapshot(value) !== snapshot(editor.getEditorState().toJSON())) editor.setEditorState(editor.parseEditorState(JSON.stringify(value)))
  }, [editor, value])
  const block = (kind: string) => editor.update(() => {
    const selected = $getSelection()
    if ($isRangeSelection(selected)) $setBlocksType(selected, () => kind === 'p' ? $createParagraphNode() : kind === 'quote' ? $createQuoteNode() : $createHeadingNode(kind as 'h2' | 'h3'))
  })
  const link = (remove = false) => editor.update(() => {
    const selected = selection.current?.clone()
    if (!selected) { setMessage('Seleccione texto dentro de un párrafo para enlazarlo.'); return }
    const nodes = selected.extract().filter($isTextNode)
    const existing = nodes[0]?.getParent()
    if ($isLinkNode(existing)) {
      if (remove) { existing.getChildren().forEach(child => existing.insertBefore(child)); existing.remove() }
      else if (target) { const [relationTo, value] = target.split(':'); existing.setFields({ linkType: 'internal', newTab: false, doc: { relationTo, value: Number(value) } }) }
      return
    }
    if (remove || !target || !nodes.length || !nodes.every(node => node.getParent() === existing)) {
      setMessage('Seleccione texto de un único párrafo y elija un contenido del sitio.'); return
    }
    const [relationTo, value] = target.split(':')
    const next = $createLinkNode({ fields: { linkType: 'internal', newTab: false, doc: { relationTo, value: Number(value) } } })
    nodes[0].insertBefore(next); nodes.forEach(node => next.append(node)); setMessage('Enlace interno por identidad añadido.')
  })
  const button = (text: string, action: () => void, pressed?: boolean) => <button type="button" disabled={readOnly} aria-pressed={pressed} onMouseDown={event => event.preventDefault()} onClick={action}>{text}</button>
  return <>
    <div role="group" aria-label={'Formato de ' + id}>
      {button('Párrafo', () => block('p'))}{button('H2', () => block('h2'))}{button('H3', () => block('h3'))}
      {button('Cita', () => block('quote'))}{button('Lista ordenada', () => editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined))}
      {button('Lista sin orden', () => editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined))}
      {button('Negrita', () => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'bold'), formats.bold)}{button('Énfasis', () => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'italic'), formats.italic)}
      {button('Deshacer', () => editor.dispatchCommand(UNDO_COMMAND, undefined))}{button('Rehacer', () => editor.dispatchCommand(REDO_COMMAND, undefined))}
    </div>
    <RichTextPlugin contentEditable={<ContentEditable id={id} aria-labelledby={id + '-label'} className="editor-body" />} ErrorBoundary={LexicalErrorBoundary} />
    <div className="editor-link-controls" role="group" aria-label={'Enlaces de ' + id}>
      <label htmlFor={id + '-link'}>Destino del enlace interno<select id={id + '-link'} disabled={readOnly} value={target} onChange={event => setTarget(event.target.value)}>
        <option value="">Seleccionar contenido del sitio</option>{Object.entries(choices ?? {}).filter(([type]) => type !== 'categories' && type !== 'tags' && type !== 'media').flatMap(([type, docs]) => docs.map(doc => <option key={`${type}:${doc.id}`} value={`${type}:${doc.id}`}>{type}: {doc.title}</option>))}
      </select></label>
      {button('Aplicar enlace', () => link())}{button('Quitar enlace', () => link(true))}
    </div><p role="status">{message}</p>
  </>
}
