---
title: "HIP"
date: 2026-12-14T01:05:04+09:00
draft: false
tags: ["amd", "gpu", "rocm"]
summary: "AMD의 GPU 프로그래밍 C++ API. CUDA와 거의 같은 모양이라 CUDA 코드를 옮기기 쉽다."
altnames: ["Heterogeneous-computing Interface for Portability"]
---

HIP(Heterogeneous-computing Interface for Portability)는 AMD ROCm 의 GPU 프로그래밍 API이자 C++ 커널 언어다.

## 무엇인가

API 이름이 CUDA와 1:1에 가깝다(`cudaMalloc` → `hipMalloc`). `hipify` 도구로 CUDA 소스를 기계적으로 바꿀 수 있다.
커널은 `hipcc`(clang 기반)로 컴파일하고, AMD GPU용 코드 오브젝트는 HSACO 형식이다.

## 알아둘 것

Linux 에서 HIP 런타임 라이브러리 이름은 `libamdhip64.so` 다. 같은 이름과 ABI로 다른 구현을 끼워 넣으면 기존 HIP 프로그램을 재컴파일 없이 다른 런타임 위에서 돌릴 수 있다.
