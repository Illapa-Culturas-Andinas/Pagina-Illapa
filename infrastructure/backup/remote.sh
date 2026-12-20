# Almacén externo de los respaldos, por su interfaz S3 (Backblaze B2 u otro). Lo cargan backup.sh y
# restore-drill.sh; las credenciales llegan por variables de entorno y nunca se escriben en disco.
: "${BACKUP_S3_BUCKET:?Defina BACKUP_S3_BUCKET}" "${BACKUP_S3_ENDPOINT:?Defina BACKUP_S3_ENDPOINT}"
: "${BACKUP_S3_ACCESS_KEY_ID:?Defina BACKUP_S3_ACCESS_KEY_ID}" "${BACKUP_S3_SECRET_ACCESS_KEY:?Defina BACKUP_S3_SECRET_ACCESS_KEY}"
export RCLONE_CONFIG_OFFSITE_TYPE=s3 RCLONE_CONFIG_OFFSITE_PROVIDER=Other
export RCLONE_CONFIG_OFFSITE_ENDPOINT="$BACKUP_S3_ENDPOINT"
export RCLONE_CONFIG_OFFSITE_REGION="${BACKUP_S3_REGION:-}"
export RCLONE_CONFIG_OFFSITE_ACCESS_KEY_ID="$BACKUP_S3_ACCESS_KEY_ID"
export RCLONE_CONFIG_OFFSITE_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET_ACCESS_KEY"
# La clave de acceso se limita al depósito: no puede crearlo ni hace falta comprobarlo.
export RCLONE_CONFIG_OFFSITE_NO_CHECK_BUCKET=true
# rclone no necesita archivo de configuración ni lo crea.
export RCLONE_CONFIG=/dev/null
remote="offsite:$BACKUP_S3_BUCKET/${BACKUP_S3_PREFIX:-platform}"

# Baja a la carpeta $1 el último respaldo completo y lo descifra con la clave privada de AGE_IDENTITY.
# Deja su marca de tiempo en $last. La clave solo toca el disco mientras dura el descifrado.
fetch_latest() {
  : "${AGE_IDENTITY:?Pase la clave privada en AGE_IDENTITY}"
  last="$(rclone lsf "$remote" --dirs-only | tr -d / | sort -r | while read -r stamp; do
    # En un almacén S3 no hay carpetas: preguntar por algo que no existe no es un error, da una lista vacía.
    rclone lsf "$remote/$stamp" --files-only 2> /dev/null | grep -qx complete && echo "$stamp" && break
  done)"
  [ -n "$last" ] || { echo "no hay ningún respaldo completo en el almacén externo" >&2; return 1; }
  rclone copy "$remote/$last" "$1" --quiet
  printf '%s\n' "$AGE_IDENTITY" > "$1/identity" && chmod 600 "$1/identity"
  for file in "$1"/*.age; do
    age -d -i "$1/identity" -o "${file%.age}" "$file" || { rm -f "$1/identity"; return 1; }
    rm -f "$file"
  done
  rm -f "$1/identity"
}
