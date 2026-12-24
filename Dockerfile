FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py model.py benchmark.py meter.py insights.py ui.js ui.css SentinelAI.html index.html sample.csv ./
ENV SENTINEL_CONTAINER=1 PYTHONDONTWRITEBYTECODE=1
RUN mkdir /app/data && chown 10001:10001 /app/data
USER 10001
EXPOSE 8080
CMD ["python","app.py"]
