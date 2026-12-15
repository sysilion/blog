---
title: "Strata"
date: 2026-12-15T12:08:33+09:00
draft: false
tags: ["llm", "local-llm", "inference"]
summary: "큰 MoE 모델을 일반 PC와 맥에서 돌리는 로컬 LLM 실행기. 데스크톱 앱과 터미널 앱이 있다."
altnames: ["Strata Desktop"]
---

Strata 는 큰 [[moe]] 모델을 소비자용 GPU 나 맥에서 돌리려고 만든 로컬 LLM 실행기다.
저장소는 [Niko1221/Strata](https://github.com/Niko1221/Strata), 라이선스는 MIT 다.

## 무엇인가

지원하는 모델이 정해져 있다. Qwen3.8-Flash-Next, Qwen4-35B-A3B, Tencent Hy4-Flash 처럼
전체 파라미터는 크고 토큰마다 쓰는 전문가는 적은 MoE 모델이 대부분이다.

- 전문가 스트리밍: 가중치가 GPU 메모리에 다 들어가지 않으면 전문가를 RAM 이나 SSD 에서 필요할 때 읽어 온다. 원래 목표는 VRAM 8~12GB 짜리 NVIDIA 카드다.
- MTP 초안 층: 작은 층이 다음 토큰 몇 개를 미리 내고 본 모델이 한 번에 검사한다. 출력은 MTP 를 끈 것과 토큰 단위로 같다.
- 하드웨어: NVIDIA RTX 20~50, AMD Radeon, Intel Arc(Linux), Apple Silicon. 맥 빌드는 NVIDIA 커널을 Metal 커널(`metal/`)로 바꾸고 서버 코드는 PC 빌드와 같이 쓴다.
- 배포 형태: Windows·Linux·Mac 데스크톱 설치본(Strata Desktop)과 터미널 앱 `strata launch`.

## 알아둘 것

API 는 OpenAI 호환과 Anthropic 호환 둘 다 연다.

```
http://127.0.0.1:8080/v1            # OpenAI 호환
http://127.0.0.1:8080/v1/messages   # Anthropic 호환
```

맥 문서(`docs/MAC.md`)는 128GB M5 Max 에서 GPU 가 쓸 수 있는 메모리를 107.5GB 로 잰다.
모델이 이 안에 다 들어가도 전용 Metal 커널 덕에 같은 GGUF 를 llama.cpp 로 돌릴 때보다 생성이 빠르다.

Windows 데스크톱 앱은 `%LOCALAPPDATA%\Programs\Strata` 에 설치되고 Node.js 를 함께 싣는다.
설정 파일 `preset.mjs` 는 업데이트할 때 순정으로 돌아가므로, 이 파일을 고치는 애드온은 업데이트 뒤 다시 적용해야 한다.
