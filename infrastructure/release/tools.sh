# Herramientas de publicación, fijadas por hash y ejecutadas como contenedores: ni el CI ni el servidor
# instalan nada. Lo cargan publish.sh y deploy.sh. RELEASE_DOCKER_ARGS añade opciones a esos contenedores
# (las pruebas contra un registro local lo usan); en uso normal va vacío.
TRIVY_IMAGE="${TRIVY_IMAGE:-aquasec/trivy@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36}" # 0.77.0
COSIGN_IMAGE="ghcr.io/sigstore/cosign/cosign@sha256:14c59b6bf8c81a92558aef3628978860e0ca4997797cff8d1bb363d61266134d" # v3.1.7
# Firma sin registro público de transparencia (las opciones son las de esta versión de cosign).
cosign_offline="--use-signing-config=false --tlog-upload=false"
images="cms web api images backup assistant"
# Las credenciales del registro, las de `docker login`, solo para leer.
docker_config="${DOCKER_CONFIG:-$HOME/.docker}"
[ -f "$docker_config/config.json" ] || { mkdir -p "$docker_config" && echo '{}' > "$docker_config/config.json"; }
tool() { # imagen, argumentos
  image="$1" && shift
  # Como root y con DOCKER_CONFIG explícito: cada herramienta trae su usuario y su carpeta personal, y
  # sin esto la que no corre como root no encuentra (o no puede leer) la sesión del registro.
  # shellcheck disable=SC2086
  docker run --rm --user 0:0 -e DOCKER_CONFIG=/docker-config -v "$docker_config/config.json:/docker-config/config.json:ro" \
    ${RELEASE_DOCKER_ARGS:-} "$image" "$@"
}
