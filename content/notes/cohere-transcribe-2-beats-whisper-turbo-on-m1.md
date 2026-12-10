---
title: "Cohere Transcribe 2가 M1에서 Whisper turbo보다 빠르고 방송 말투도 더 맞게 받아 적었다"
date: 2026-12-09T19:58:45+09:00
draft: false
tags: ["asr", "cohere", "chicle"]
summary: "치지직 하이라이트 170초를 nano는 6.9초, 2B는 17.4초에 끝냈다. mlx-whisper turbo는 39.4초. 2B는 휴방·출첵·쇼츠를 맞게 썼다."
---

## 무슨 일이

[[cohere-transcribe]] 2.0이 공개돼서 chicle 하이라이트 전사 기본 엔진인 [[whisper]] large-v3-turbo([[mlx]])와 같은 클립으로 비교했다.
클립은 치지직 VOD 15768026(아야 AYA)의 하이라이트 4개 구간, 33~68초씩 합계 170초다. 장비는 M1 16GB.

| 엔진 | 170초 처리 | RTF |
| --- | --- | --- |
| mlx-whisper large-v3-turbo | 39.4초 | 0.232 |
| Cohere Transcribe 2 nano (450M, MPS fp16) | 6.9초 | 0.040 |
| Cohere Transcribe 2 (2B, MPS fp16) | 17.4초 | 0.103 |

Whisper는 30초대 클립 세 개를 각 4초 남짓에 끝냈지만 68초 클립 하나에서 26.8초를 썼다. 30초 창을 넘기는 긴 클립에서만 느려졌는데 원인은 따로 확인하지 않았다.

받아 쓴 내용에서 차이가 난 곳:

| 들린 말 | Whisper turbo | nano | 2B |
| --- | --- | --- | --- |
| 휴방 | 휴망 | 휴망 | 휴방 |
| 출첵 | 출체 | 출제 | 출첵 |
| 유튜브 쇼츠 | 유튜브 쇼트 | 유튜브 쇼츠 | 유튜브 쇼츠 |
| 오 일 잘한다 | 오 일 잘한다 | 오 일 저런다 | 오 일 잘한다 |
| 러비들은 | 로비 뜨론 | 러비들은 | 러비들은 |
| 엑셀 버튜버 쇼츠 보고 왔습니다 | (빠짐) | 있음 | 있음 |
| 무슨 멘트? | 무슨 말 | 무슨 | 무슨 멘트? |

세 엔진 모두 틀린 곳도 있다. 치지직은 "치즈직/치즈지"로 나왔고, 2B는 "40대"를 "사십 대"로 풀어 썼다.
Cohere 쪽은 "아니야 아니야", "아유" 같은 추임새와 말 더듬음을 그대로 남기고 문장부호를 찍는다. Whisper는 이런 걸 일부 빼고 매끄럽게 이었다.

## 원인

Transcribe 2의 학습 언어 14개에 한국어가 들어 있고 기본 모드가 verbatim이다. 반복 추임새가 남는 것은 그 모드 때문이다.
nano가 빠른 것은 크기(450M)로 설명되지만, 2B가 0.8B인 Whisper turbo보다 빠른 이유는 이번 측정만으로는 모른다. 30초대 클립끼리만 보면 2B(3.4~3.7초)와 Whisper(4.1~4.3초)의 차이는 작다.
클립 하나, 화자 하나로 본 결과라 CER로 수치화하지는 않았다.

## 재현

```bash
uv venv -p 3.12 venv
VIRTUAL_ENV=venv uv pip install torch soundfile \
  "transformers[torch,audio] @ git+https://github.com/huggingface/transformers"
venv/bin/python - <<'PY'
import soundfile as sf, torch, time
from transformers import AutoModelForSpeechSeq2Seq, AutoProcessor
mid = "CohereLabs/cohere-transcribe-2.0"   # 또는 -nano
proc = AutoProcessor.from_pretrained(mid)
model = AutoModelForSpeechSeq2Seq.from_pretrained(mid, dtype=torch.float16).to("mps").eval()
audio, _ = sf.read("clip.wav", dtype="float32")   # 16kHz mono
inp = proc.apply_transcription_request(audio, language="ko").to(model.device, dtype=model.dtype)
t = time.time()
out = model.generate(**inp, max_new_tokens=448)
print(time.time() - t, proc.decode(out, skip_special_tokens=True, audio_chunk_index=inp["audio_chunk_index"])[0])
PY
```

transformers 릴리스판에는 아직 모델이 없어 main 브랜치가 필요하다(테스트 시점 `5.28.0.dev0`). 첫 `generate` 는 MPS 커널 컴파일 때문에 느리니 한 번 버리고 잰다.

## 그래서

chicle 하이라이트 전사에 넣을 후보로는 2B가 가장 낫다. Whisper보다 2배 넘게 빠르고 방송 은어를 더 맞게 쓴다.
다만 붙이기 전에 볼 것이 남았다. torch와 transformers main을 끌어와야 하고(프로젝트 venv에는 지금 torch가 없다), vodcut 점프컷에 필요한 단어 시각(`return_alignment_logits`)은 공식 평가가 영어·프랑스어·네덜란드어뿐이라 한국어로 따로 확인해야 한다.

## 한 줄

> 한국어 STT 엔진을 바꿀지 볼 때는 30초를 넘는 클립을 꼭 하나 섞어서 잰다. Whisper turbo는 그 클립에서만 오디오 1초당 처리 시간이 세 배로 늘었다.
