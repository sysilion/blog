---
title: "XDNA"
date: 2026-12-14T01:05:04+09:00
draft: false
tags: ["amd", "npu", "hardware"]
summary: "AMD Ryzen AI 칩에 들어간 NPU 아키텍처. AI Engine(AIE) 타일 배열로 이뤄진다."
altnames: ["AMD XDNA", "AIE", "AI Engine"]
---

XDNA는 AMD가 Ryzen AI 프로세서에 넣는 NPU(신경망 처리 장치) 아키텍처다. Xilinx 인수로 들어온 AI Engine 기술이 바탕이다.

## 구조

AI Engine(AIE) 타일을 2차원으로 깔아 놓은 배열이다. 타일마다 벡터 프로세서와 로컬 SRAM이 있고, 타일끼리 스트림으로 데이터를 넘긴다.
GPU처럼 같은 커널을 수천 스레드로 뿌리기보다, 데이터를 타일 사이로 흘려보내는 파이프라인 방식에 맞다.

- XDNA 2 / AIE2P: Strix Point, Strix Halo, Krackan Point 세대.

## 알아둘 것

Linux 커널 드라이버는 `amdxdna`(DRM), Windows 는 MCDM 드라이버다. 사용자 공간에서는 보통 XRT 런타임을 거쳐 접근한다.
