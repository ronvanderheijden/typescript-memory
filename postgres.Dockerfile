FROM postgres:18.4-trixie

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ca-certificates \
        build-essential \
        git \
        postgresql-server-dev-18 \
    && update-ca-certificates \
    && git clone --branch v0.8.3 https://github.com/pgvector/pgvector.git /tmp/pgvector \
    && cd /tmp/pgvector && make OPTFLAGS="" && make install OPTFLAGS="" \
    && apt-get purge -y --auto-remove \
        build-essential \
        git \
        postgresql-server-dev-18 \
    && rm -rf /tmp/pgvector /var/lib/apt/lists/*
