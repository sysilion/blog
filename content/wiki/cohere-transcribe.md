---
title: "Cohere Transcribe"
date: 2026-12-09T19:58:45+09:00
draft: false
tags: ["asr", "stt", "cohere"]
summary: "Cohere가 Apache 2.0으로 공개한 음성 인식 모델. 2.0은 2B와 nano(450M) 두 크기에 한국어 포함 14개 언어를 지원한다."
altnames: ["Cohere Transcribe 2", "cohere-transcribe-2.0", "Transcribe 2"]
---

Cohere Transcribe 는 Cohere가 오픈 웨이트(Apache 2.0)로 공개한 음성 인식(ASR) 모델이다. 2026-12에 나온 2.0이 현재판이다.

## 구조

- conformer 인코더와 디코더로 된 seq2seq 모델이다. 크기는 둘이다.
  - `CohereLabs/cohere-transcribe-2.0`: 2B, safetensors 4.3GB
  - `CohereLabs/cohere-transcribe-2.0-nano`: 450M, 0.9GB
- 언어 14개: 영어, 프랑스어, 독일어, 이탈리아어, 스페인어, 포르투갈어, 그리스어, 네덜란드어, 폴란드어, 중국어, 일본어, 한국어, 베트남어, 아랍어. 언어를 지정하지 않으면 자동 감지한다.
- 출력 모드는 verbatim(기본)과 clean 두 가지다. verbatim은 추임새와 말 더듬음까지 남긴다.
- `generate(..., return_alignment_logits=True)` 와 `processor.align_word_timestamps` 로 10ms 단위 단어 시각을 낸다. 강제 정렬기로도 쓸 수 있다.
- 실행 경로: transformers(`AutoModelForSpeechSeq2Seq`), vLLM(OpenAI 호환 `/v1/audio/transcriptions`, `-vllm` 저장소), mlx-audio, Cohere API(`/v2/audio/transcriptions`, 파일 25MB 상한).

## 알아둘 것

- transformers는 35초가 넘는 오디오를 알아서 나눠 처리한다. 디코딩 결과를 합칠 때 `audio_chunk_index` 를 `decode` 에 넘겨야 한다.
- 2.0 공개 직후에는 transformers 릴리스판에 모델이 없어 main 브랜치 설치가 필요했다. Python 3.11 이상.
- 단어 시각 정확도는 영어·프랑스어·네덜란드어로만 평가됐다. 한국어 단어 시각은 공식 수치가 없다.
- 공식 FLEURS 한국어 CER은 2B 기준 2.28이다.
