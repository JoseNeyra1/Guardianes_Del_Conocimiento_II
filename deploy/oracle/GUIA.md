# Montar el juego en Oracle Cloud Always Free (Santiago)

Una sola máquina con Docker: el juego (el mismo `Dockerfile` de Railway), Postgres y Caddy (HTTPS automático).
Primero se monta como **copia de prueba** al lado de Railway; Railway sigue igual hasta decidir la mudanza.

## 1. La cuenta

1. Regístrate en https://signup.cloud.oracle.com/ (la tarjeta es solo para verificar identidad).
2. **Región de origen (Home Region): `Chile Central (Santiago)`.** No se cambia después, y lo gratis solo vale ahí.
3. Recomendado, cuando la cuenta ya funcione: *Billing → Upgrade and Manage Payment → Pay As You Go*.
   Sigue sin costo dentro de lo Always Free, pero Oracle ya no recupera máquinas "ociosas"
   (las cuentas gratis pierden la máquina si pasa 7 días con CPU, red y memoria casi en cero).
   Para no gastar sin querer: *Billing → Budgets* con un presupuesto de 1 USD y aviso por correo.

## 2. La llave SSH (en tu PC, PowerShell)

```powershell
ssh-keygen -t ed25519 -f "$env:USERPROFILE\.ssh\oracle_gdc"
```

Deja la frase vacía o pon una que recuerdes. La parte pública es `oracle_gdc.pub`.

## 3. La máquina

*Menú → Compute → Instances → Create instance*:

- **Image:** Canonical Ubuntu 24.04.
- **Shape:** *Ampere* → `VM.Standard.A1.Flex`, **2 OCPU y 12 GB** (lo gratis llega a 4 y 24; así queda margen para una segunda máquina).
  Si dice *Out of capacity*, prueba otro *Availability domain*, 1 OCPU / 6 GB, o vuelve a intentar más tarde.
- **Networking:** *Create new virtual cloud network* y *public subnet*, con **Assign a public IPv4 address**.
- **SSH keys:** *Upload public key files* → `oracle_gdc.pub`.
- **Boot volume:** 50 GB alcanza (lo gratis llega a 200 GB en total).

Anota la **IP pública** de la máquina.

## 4. Abrir los puertos 80 y 443

Hay **dos** cortafuegos y hay que abrir los dos.

**a) En Oracle:** *Instance → Subnet → Security List (Default) → Add Ingress Rules*:
Source CIDR `0.0.0.0/0`, IP protocol TCP, destination port `80,443`.

**b) Dentro de Ubuntu** (las imágenes de Oracle traen iptables que rechaza todo salvo SSH):

```bash
ssh -i ~/.ssh/oracle_gdc ubuntu@IP_PUBLICA
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save
```

## 5. Docker

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker ubuntu
exit   # salir y volver a entrar por SSH para que tome el grupo
```

## 6. El código

El repositorio es privado: en GitHub crea un *fine-grained token* de solo lectura para este repo
(*Settings → Developer settings → Personal access tokens*) y úsalo como contraseña al clonar.

```bash
git clone https://github.com/USUARIO/REPO.git gdc
cd gdc
cp deploy/oracle/.env.example deploy/oracle/.env
nano deploy/oracle/.env
```

En el `.env`:

- `DOMAIN`: sin dominio propio, la IP con guiones + `.sslip.io` (IP `129.151.10.20` → `129-151-10-20.sslip.io`).
- `POSTGRES_PASSWORD`: una clave larga (`openssl rand -hex 24`).
- `SESSION_SECRET`: el mismo valor que tiene Railway.

## 7. Encender

```bash
docker compose -f deploy/oracle/docker-compose.yml --env-file deploy/oracle/.env up -d --build
docker compose -f deploy/oracle/docker-compose.yml logs -f app
```

La primera compilación tarda unos minutos. Cuando el log diga `[db] Tablas listas.` y `Server listening`,
abre `https://TU-DOMINIO` (Caddy saca el certificado solo en el primer acceso).

**Medir:** el número 📶 de la esquina del juego, desde casa y desde el colegio, comparado con Railway (~170 ms).
El servidor también escribe `[red] … ping mediana` cada minuto en el log.

## 8. Actualizar a una versión nueva

**Automático (desde la 0.21.0):** cada push a `main` corre `.github/workflows/deploy-oracle.yml`. GitHub empaqueta el código, lo copia por SSH y corre `deploy/oracle/actualizar.sh` en el servidor: compila en `~/gdc.new` (si falla, la versión en línea sigue igual), cambia de carpeta y reinicia el juego. El servidor no necesita acceso al repositorio. Se ve en GitHub → Actions → «Desplegar en Oracle», y se puede lanzar a mano con «Run workflow».

Necesita tres secretos en GitHub → Settings → Secrets and variables → Actions:

| Secreto | Valor |
|---|---|
| `ORACLE_HOST` | la IP pública del servidor |
| `ORACLE_SSH_KEY` | la llave privada solo para GitHub (`ssh-keygen -t ed25519 -N "" -f oracle_gh_deploy`; su `.pub` va en `~/.ssh/authorized_keys` del servidor con el prefijo `restrict `) |
| `ORACLE_KNOWN_HOSTS` | la salida de `ssh-keyscan -t ed25519 IP` |

Sin `ORACLE_HOST` el workflow solo avisa y no hace nada.

**A mano** (desde tu PC, en la carpeta del repo):

```bash
git archive --format=tar.gz -o gdc.tgz main
scp gdc.tgz ubuntu@IP:/tmp/gdc.tgz
ssh ubuntu@IP 'bash -s' < deploy/oracle/actualizar.sh
```

Las partidas en curso se cortan al reiniciar, igual que en Railway: subir a `main` fuera del horario de clases.

## 9. Copias de la base de datos

Copia diaria a las 3:00, guardando 14 días (`crontab -e` y pegar en una sola línea):

```
0 3 * * * cd ~/gdc && mkdir -p ~/backups && docker compose -f deploy/oracle/docker-compose.yml exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' | gzip > ~/backups/gdc-$(date +\%F).sql.gz && find ~/backups -name 'gdc-*.sql.gz' -mtime +14 -delete
```

Conviene bajar de vez en cuando alguna copia a tu PC (`scp`), porque si se pierde la máquina se pierden también las copias.

## 9b. Cuenta de admin (v0.26.0)

El panel del admin está en `/admin`. No tiene registro: la cuenta se crea desde la máquina.

```bash
cd ~/gdc
docker compose -f deploy/oracle/docker-compose.yml --env-file deploy/oracle/.env exec app node tools/createAdmin.mjs correo@ejemplo.com "Equipo del juego"
```

- Imprime una contraseña temporal una sola vez. Guárdala en un gestor de contraseñas.
- Volver a correrlo con el mismo correo pone una contraseña nueva y cierra las sesiones abiertas de esa cuenta.
- Desde que existe un admin, las fichas que publican los profesores pasan por la cola de revisión antes de entrar al juego.

## 10. Mudanza definitiva (solo si la prueba sale bien)

1. Avisar y elegir un momento sin clases.
2. Copiar los datos de Railway (en Railway: *Postgres → Connect → Public URL*):

   La base de Oracle tiene que estar **vacía**, y el juego apagado (al encender crea sus tablas):

   ```bash
   C="docker compose -f deploy/oracle/docker-compose.yml --env-file deploy/oracle/.env"
   $C down -v                      # borra los datos de prueba
   $C up -d db                     # solo Postgres
   docker run --rm postgres:17-alpine pg_dump --no-owner "URL_PUBLICA_DE_RAILWAY" > railway.sql
   $C exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" "$POSTGRES_DB"' < railway.sql
   $C up -d                        # juego y Caddy
   ```
3. Pasar a los alumnos el enlace nuevo. Dejar Railway unos días por si hay que volver.
