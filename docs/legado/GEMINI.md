# Dependências que matam o limite de tokens
node_modules/
**/node_modules/
venv/
.venv/
env/

# Arquivos gerados pelo Django/Docker
staticfiles/
media/
__pycache__/
*.pyc
db.sqlite3

# Se o Docker criou pastas locais para os volumes:
postgres_data/
media_volume/
static_volume/

# Versionamento e Logs
.git/
.docker/
*.log

# Also add lock files that are large and useless for logic
package-lock.json
yarn.lock
poetry.lock

# Images and Assets (which consume tokens if the tool tries to read metadata)
*.png
*.jpg
*.jpeg
*.gif
*.svg
*.pdf