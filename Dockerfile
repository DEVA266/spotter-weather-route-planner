FROM node:24-slim AS ui
WORKDIR /src
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ .
RUN npm run build

FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 DJANGO_DEBUG=False
WORKDIR /app/backend
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ .
COPY --from=ui /src/dist /app/frontend/dist
RUN useradd --create-home planner && mkdir -p .cache staticfiles && chown planner .cache
USER planner
EXPOSE 8000
CMD ["sh","-c","exec gunicorn wsgi:application --bind 0.0.0.0:${PORT:-8000} --workers 2 --threads 4 --timeout 90"]
