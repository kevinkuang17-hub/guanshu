FROM python:3.12-slim
LABEL org.opencontainers.image.version="4.4.0"
WORKDIR /srv/guanshu
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 DATA_DIR=/data CONTAINER_NETWORK=1
COPY requirements.txt ./
RUN pip install --no-cache-dir --only-binary=:all: -r requirements.txt && mkdir -p /data deploy && chown 10001:10001 /data
COPY --chown=10001:10001 app.py engine.py accounts.py ledger.py entries.py official.py auditfeed.py settlement.py schedule.py macau.py model.py intelligence.py rolling.py source.py distribution.py webclip.py scanlogin.py maxcheck.py drawlive.py ultra.py longrun.py tomorrow.py ./
COPY --chown=10001:10001 web/ web/
USER 10001:10001
CMD ["python","app.py","--server"]
