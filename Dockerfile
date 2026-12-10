FROM python:3.13-slim
WORKDIR /app
COPY server/requirements.txt server/requirements.txt
RUN pip install --no-cache-dir -r server/requirements.txt
COPY server server
COPY docs docs
ENV PORT=8765 PYTHONUNBUFFERED=1
EXPOSE 8765
USER nobody
CMD ["python", "server/bridge.py"]
