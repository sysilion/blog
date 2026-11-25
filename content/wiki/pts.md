---
title: "PTS"
date: 2026-11-11T10:26:16+09:00
draft: false
tags: ["ffmpeg", "video"]
summary: "Presentation Timestamp. 프레임이나 오디오 샘플을 재생할 시각."
altnames: ["Presentation Timestamp", "start_time"]
---

컨테이너 안의 프레임이나 오디오 패킷마다 붙는, 언제 재생할지를 나타내는 시각이다.

## 무엇인가

- 스트림마다 첫 PTS가 다를 수 있다. `ffprobe`의 `start_time`이 각 스트림의 첫 PTS다.
- 재생기는 PTS로 영상과 음성을 맞춘다. 오디오의 `start_time`이 1초면, 영상이 시작하고 1초 뒤에 소리가 나온다.
- HLS 조각을 이어 붙인 파일은 첫 조각의 오프셋 때문에 스트림마다 `start_time`이 어긋나는 일이 흔하다.

## 알아둘 것

- `ffmpeg -i in.mp4 -vn out.wav`처럼 음성만 뽑으면 첫 샘플이 0초가 되어 앞의 공백이 사라진다. 영상 기준 시각을 지키려면 `-af aresample=async=1:first_pts=0`으로 앞을 무음으로 채운다.
- 출력 쪽 `-ss`로 자르면 입력 PTS 기준으로 잘라서 공백이 반영된다.
