---
title: "이미지를 다시 빌드했는데 보안 패치가 안 들어갔다: RUN 층 캐시"
date: 2026-12-09T17:51:03+09:00
draft: false
tags: ["docker", "보안", "ci", "삽질"]
summary: "RUN 줄 글자가 같으면 BuildKit 은 닷새 전 패키지 설치 층을 그대로 쓴다. --pull 로는 안 깨지고, 주기적인 builder prune 이 필요했다."
---

## 무슨 일이

Rocky Linux 9 바탕 컨테이너 이미지에 `python3` 보안 권고가 나왔다(`tarfile` 취약점, 고친 판 `3.9.25-17.el9_9.1`).
이미지는 CI 가 커밋마다 다시 빌드한다. 그날 빌드된 이미지를 열어 봤다.

```text
$ docker run --rm --entrypoint rpm <image>:<오늘 빌드> -q python3 python3-libs
python3-3.9.25-17.el9_9.x86_64
python3-libs-3.9.25-17.el9_9.x86_64
```

저장소에는 `.el9_9.1` 이 이미 올라와 있었다. 오늘 빌드한 이미지라서 당연히 새 판이 들어 있을 거라고 생각했다. 틀렸다.

## 원인

층마다 만든 시각을 보면 바로 드러난다.

```bash
docker history --no-trunc --format '{{.CreatedAt}} | {{.CreatedBy}}' <image>:<오늘 빌드>
```

애플리케이션 jar 를 복사하는 층은 그날 14:57 에 만들어졌다. `microdnf` 로 패키지를 까는 층은 닷새 전 16:48 그대로였다.

[[buildkit]] 은 `RUN` 줄의 글자와 그 앞 층이 같으면 캐시된 층을 다시 쓴다. 패키지 저장소의 내용이 바뀌었는지는 보지 않는다.
CI 의 `docker build` 에는 `--pull` 도 `--no-cache` 도 없었다. 그래서 몇 번을 다시 빌드해도 패키지 층은 처음 만든 날에 멈춰 있었다.
다른 서버에서 `--no-cache` 로 빌드해 보니 `.el9_9.1` 이 들어갔다.

`python3` 는 Dockerfile 에서 직접 설치하지도 않았다. `nss` 가 `crypto-policies-scripts` 를 끌고 오고, 그 패키지가 `/usr/bin/python3` 를 요구한다.

```bash
rpm -q --whatrequires /usr/bin/python3
rpm -q --whatrequires crypto-policies-scripts
```

여러 줄기의 이미지 가운데 한 줄기만 이미 `.el9_9.1` 이었다. 그 줄기는 우연히 캐시가 맞지 않아 설치 층을 새로 만든 것이었다.

## 재현

실제 Dockerfile 을 줄인 모양이다. 이 파일 그대로 돌려 보지는 않았다.

```dockerfile
FROM rockylinux/rockylinux:9-minimal
RUN microdnf -y install nss && microdnf clean all
```

```bash
docker build -t cache-test .       # 오늘 빌드
# 저장소에 새 보안 판이 나온 뒤
docker build -t cache-test .       # 설치 층이 CACHED, 옛 판 그대로
docker build --pull -t cache-test .   # 바탕 이미지가 그대로면 여전히 CACHED
docker run --rm --entrypoint rpm cache-test -q python3
```

## 그래서

세 가지를 넣었다.

1. Dockerfile 설치 줄에 `microdnf -y upgrade` 와 `rpm -q python3 python3-libs` 를 넣었다. 빌드 로그에 판이 남는다.
2. 빌드에 `--pull` 을 붙였다. 빌드가 0.7~0.8초 늘었다. 그런데 `--pull` 만으로는 부족했다. 바탕 이미지 태그가 바뀌지 않았으면 `RUN` 층은 다음 빌드에서도 `CACHED` 로 나왔다.
3. 빌드 머신에 매주 `docker builder prune -af` 를 cron 으로 걸었다. prune 뒤 첫 빌드는 419~613초 걸렸다. 평소에는 91~219초다.

이미지는 커졌다. 418MB 에서 447MB 가 됐다. `upgrade` 가 Python 말고 다른 패키지도 올렸고, 바탕 OS 의 마이너 버전도 9.8 에서 9.9 로 올랐다.

## 한 줄

> 빌드가 성공했다고 패키지가 새로 깔린 건 아니다. 보안 패치는 이미지 안에서 `rpm -q` 로 확인한다.
