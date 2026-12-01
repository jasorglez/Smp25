#!/bin/bash
set -euo pipefail
umask 077
export PATH="/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export LC_ALL=C

SQL_HOST="66.179.240.10"
SQL_PORT="56969"
SQL_USER="Microservicio"
REMOTE_DIR="/var/opt/mssql/backup"
SSH_HOST="bi2-sqlbackup"
LOCAL_ROOT="$HOME/Backups/SQLServer"
LOG_FILE="$HOME/Library/Logs/bi2-sqlserver-backup.log"
KEYCHAIN_SERVICE="BI2_SQLSERVER_ADMIN_BACKUP"
DATABASES=(administration clinica mantenimiento municipio nominas production security smp warehouses)

mkdir -p "$LOCAL_ROOT" "$HOME/Library/Logs"
exec >> "$LOG_FILE" 2>&1
echo "===== Inicio $(date '+%Y-%m-%d %H:%M:%S') ====="

export SQLCMDPASSWORD="$(/usr/bin/security find-generic-password -a "$SQL_USER" -s "$KEYCHAIN_SERVICE" -w)"
if [[ -z "$SQLCMDPASSWORD" ]]; then
  echo "ERROR: no se encontró la contraseña SQL en el llavero."
  exit 1
fi

STAMP="$(date '+%Y-%m-%d_%H-%M-%S')"
for DATABASE in "${DATABASES[@]}"; do
  LOCAL_DIR="$LOCAL_ROOT/$DATABASE"
  mkdir -p "$LOCAL_DIR"
  BACKUP_NAME="${DATABASE}_${STAMP}.bak"
  REMOTE_FILE="$REMOTE_DIR/$BACKUP_NAME"
  LOCAL_FILE="$LOCAL_DIR/$BACKUP_NAME"

  echo "===== Respaldo de $DATABASE: $BACKUP_NAME ====="
  sqlcmd -S "tcp:$SQL_HOST,$SQL_PORT" -U "$SQL_USER" -d master -C -b \
    -Q "BACKUP DATABASE [$DATABASE] TO DISK = N'$REMOTE_FILE' WITH COPY_ONLY, CHECKSUM, STATS = 10"

  printf 'get "%s" "%s"\n' "$REMOTE_FILE" "$LOCAL_FILE" | sftp -oBatchMode=yes -b - "$SSH_HOST"
  test -s "$LOCAL_FILE"

  REMOTE_HASH="$(ssh -oBatchMode=yes "$SSH_HOST" "sha256sum '$REMOTE_FILE'" | awk 'NR == 1 {print $1}')"
  LOCAL_HASH="$(shasum -a 256 "$LOCAL_FILE" | awk '{print $1}')"
  if [[ -z "$REMOTE_HASH" || "$REMOTE_HASH" != "$LOCAL_HASH" ]]; then
    echo "ERROR: la copia de $DATABASE no coincide. Se conservan respaldos anteriores."
    exit 1
  fi

  echo "Copia verificada: $DATABASE SHA256=$LOCAL_HASH"
  echo "Eliminando respaldos de $DATABASE con más de siete días..."
  ssh -oBatchMode=yes "$SSH_HOST" \
    "find '$REMOTE_DIR' -maxdepth 1 -type f -name '${DATABASE}_*.bak' -mtime +6 -delete"
  find "$LOCAL_DIR" -maxdepth 1 -type f -name "${DATABASE}_*.bak" -mtime +6 -delete
done

unset SQLCMDPASSWORD
echo "===== Terminado correctamente $(date '+%Y-%m-%d %H:%M:%S') ====="
