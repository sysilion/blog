---
title: "VOD 첫 조각의 음성이 1.024초 늦게 시작해서 자막이 그만큼 일찍 떴다"
date: 2026-11-11T10:26:16+09:00
draft: false
tags: ["ffmpeg", "자막", "vodcut"]
summary: "HLS에서 받은 mp4의 오디오 start_time이 1.024초였다. 음성만 따로 뽑아 전사하면 자막 시각이 그만큼 당겨진다."
---

## 무슨 일이

같은 구간을 Gemini 3.5 Transcribe로 단어 시각까지 받아, 기존 Whisper 자막의 단어 시각과 맞춰 봤다. 대부분 구간은 중앙값 0.1초 안에서 맞았다. 그런데 VOD 첫 30분 클립 안의 구간만 Gemini 쪽이 1.06초씩 늦었다.

## 원인

VOD 첫 클립의 `clip.mp4`는 오디오 스트림이 1.024초에 시작한다. 영상은 0.037초에 시작하므로, 재생기 기준으로는 앞 1초 동안 소리가 없다. 나머지 클립은 둘 다 0초에서 시작한다.

```bash
ffprobe -v error -show_entries stream=codec_type,start_time -of csv=p=0 clip.mp4
# video,0.037333
# audio,1.024000
```

Whisper 자막은 같은 VOD에서 오디오만 따로 받은 m4a로 만들었다. 이 파일을 디코딩하면 첫 샘플이 0초가 된다. 그래서 자막 시각이 영상 기준보다 1.024초 앞당겨졌다. Gemini 쪽은 `clip.mp4`에서 `-ss`로 잘라 보냈기 때문에 [[pts]] 기준 시각이 그대로 살아 있었다.

vodcut 자체 전사는 `aresample=async=1:first_pts=0` 필터로 앞을 무음으로 채워서 이 문제가 없다.

## 재현

```bash
# 첫 샘플이 0초로 당겨진다
ffmpeg -i clip.mp4 -vn -ac 1 -ar 16000 a.wav
# 앞을 무음으로 채워 영상 시각과 맞춘다
ffmpeg -i clip.mp4 -vn -af aresample=async=1:first_pts=0 -ac 1 -ar 16000 b.wav
for f in a.wav b.wav; do ffprobe -v error -show_entries format=duration -of csv=p=0 $f; done
# 1798.976000
# 1799.962688   (b가 약 1초 길다)
```

## 그래서

해당 클립 5개의 자막과 단어 시각을 1.024초 뒤로 밀었다. 다시 비교하니 1초 넘게 어긋난 단어가 43%에서 6%로 줄었다.

## 한 줄

영상과 따로 받은 음성으로 자막을 만들 때는 먼저 양쪽 `start_time`을 `ffprobe`로 비교하고, 음성 추출에는 `first_pts=0`을 붙인다.
