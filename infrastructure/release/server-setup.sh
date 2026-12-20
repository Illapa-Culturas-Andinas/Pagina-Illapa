#!/bin/sh
# Prepara un servidor nuevo (Debian o Ubuntu) para la plataforma. Una vez, como root:
#   sh server-setup.sh "<clave pública SSH del usuario de despliegue>"
# Instala Docker, crea el usuario `deploy` (entra solo con esa clave) y la carpeta /srv/platform, abre
# en el cortafuegos solo SSH, HTTP y HTTPS y activa las actualizaciones de seguridad. Se puede repetir.
set -eu
key="${1:?Pase la clave pública SSH del usuario de despliegue}"
case "$key" in ssh-ed25519\ * | ssh-rsa\ * | ecdsa-*) ;; *) echo "eso no es una clave pública SSH" >&2; exit 1 ;; esac
[ "$(id -u)" = 0 ] || { echo "ejecútelo como root" >&2; exit 1; }
user=deploy
path=/srv/platform
export DEBIAN_FRONTEND=noninteractive
. /etc/os-release

apt-get update -q
apt-get install -y -q ca-certificates curl ufw unattended-upgrades
# Docker, del repositorio oficial de su fabricante.
install -m 0755 -d /etc/apt/keyrings
curl -fsSL "https://download.docker.com/linux/$ID/gpg" -o /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/$ID $VERSION_CODENAME stable" > /etc/apt/sources.list.d/docker.list
apt-get update -q
apt-get install -y -q docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# El usuario de despliegue maneja Docker (equivale a administrar el servidor) y solo entra con su clave.
id "$user" > /dev/null 2>&1 || useradd --create-home --shell /bin/bash "$user"
usermod --append --groups docker "$user"
passwd --lock "$user" > /dev/null
install -d -m 700 -o "$user" -g "$user" "/home/$user/.ssh"
printf '%s\n' "$key" > "/home/$user/.ssh/authorized_keys"
chown "$user:$user" "/home/$user/.ssh/authorized_keys" && chmod 600 "/home/$user/.ssh/authorized_keys"
install -d -m 750 -o "$user" -g "$user" "$path"

# Cortafuegos: solo SSH, HTTP y HTTPS (HTTP/3 incluido). Los puertos de los servicios no salen del servidor.
# Por puerto y no por perfil: el perfil «OpenSSH» no existe en todas las instalaciones.
ufw allow 22/tcp > /dev/null
ufw allow 80/tcp > /dev/null
ufw allow 443/tcp > /dev/null
ufw allow 443/udp > /dev/null
ufw --force enable > /dev/null
# Sin contraseñas por SSH, si root ya entra con clave (para no dejar el servidor sin acceso).
if [ -s /root/.ssh/authorized_keys ]; then
  printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\n' > /etc/ssh/sshd_config.d/10-solo-claves.conf
  systemctl reload ssh 2> /dev/null || systemctl reload sshd 2> /dev/null || true
fi
systemctl enable --now docker > /dev/null 2>&1 || true
echo "servidor listo: usuario $user, carpeta $path, $(docker --version)"
