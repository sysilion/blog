---
title: "Basalt"
date: 2026-12-15T14:38:43+09:00
draft: false
tags: ["llm", "local-llm", "inference", "cuda"]
summary: "NVIDIA Blackwell GPU 전용으로 다듬은 로컬 LLM 추론 엔진. Strata 를 포크해 시작했다."
---

Basalt 는 NVIDIA Blackwell GPU 에 맞춘 로컬 LLM 추론 엔진이다.
저장소는 [jesdga95/basalt](https://github.com/jesdga95/basalt), 라이선스는 MIT 다. [[strata]] 를 포크해 시작했고 README 의 크레딧에도 그렇게 적혀 있다.

## 무엇인가

모델 하나가 `.basalt` 파일 하나다. 서버는 OpenAI 호환 API 와 Anthropic 호환 API 를 함께 연다.

- [[moe]] 배치: VRAM 에 다 들어가지 않는 전문가는 시스템 RAM 이나 SSD 에 두고, 자주 쓰는 전문가는 VRAM 캐시에 올린다.
- 초안 모델(drafter): 모델마다 MTP, DFlash 2, next-n 같은 투기적 디코딩 방식을 하나씩 지정한다.
- 양자화: NVFP4 묶음, 그리고 전문가마다 비트 수를 달리하는 STQ-Trellis(1.50~4.00 bpw).
- 서빙: 슬롯(`--max-running`), KV 풀(`--kv-pool`), `x-session-id` 헤더 기반 세션 고정, RAM·디스크 2단 대화 캐시([[kv-cache]] 재사용).
- 운영: 웹 콘솔, `/health`, Prometheus `/metrics`, `/openapi.json`.

지원 모델은 Qwen3.8-Flash-Next, Qwen4-35B-A3B, DeepSeek-V4.1-Flash, Hy4-flash, Gemma 4 등이다.

## 알아둘 것

GPU 조건이 좁다. compute capability 12.0(RTX 50 계열 Blackwell) 또는 12.1(DGX Spark, GB10)이어야 하고 R580 이상 드라이버와 CUDA 13 이 필요하다.
Apple Silicon 과 AMD 는 지원하지 않는다. 그런 하드웨어라면 원본인 Strata 를 쓴다.

```bash
bin/basalt doctor                                   # 환경 점검
bin/basalt serve --config basalt_config.json
curl -sS http://127.0.0.1:8080/v1/chat/completions -H 'Content-Type: application/json' \
  -d '{"model":"qwen4","messages":[{"role":"user","content":"Reply with the word ready."}],"max_tokens":32}'
```

미리 빌드된 Linux 바이너리는 glibc 2.38 이 필요해서 Ubuntu 22.04 에서는 돌지 않는다. 소스 빌드나 컨테이너를 쓴다.

전문가가 VRAM 과 RAM 에 나뉘어 있으면 어느 쪽에서 계산했는지에 따라 결과 비트가 달라질 수 있다.
그래서 temperature 0 이어도 단독 실행과 배치 실행의 출력이 같다고 기대하면 안 된다.
