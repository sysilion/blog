---
title: "IREE"
date: 2026-12-14T01:05:04+09:00
draft: false
tags: ["compiler", "ml", "runtime"]
summary: "MLIR 기반 ML 컴파일러와 경량 런타임. 모델을 여러 하드웨어용 실행 파일로 낮추고 HAL 위에서 돌린다."
altnames: ["Intermediate Representation Execution Environment"]
---

IREE(Intermediate Representation Execution Environment)는 MLIR 기반의 머신러닝 컴파일러이자 런타임이다.
원래 Google에서 시작했고 지금은 LF AI & Data 재단 산하 오픈소스 프로젝트다.

## 구조

- 컴파일러: PyTorch·JAX·TFLite 등에서 가져온 모델을 MLIR 단계로 낮춰서 CPU, GPU(Vulkan, CUDA, ROCm, Metal) 용 실행 파일을 만든다.
- 런타임: C로 짠 작은 라이브러리. 장치·메모리·큐를 추상화한 HAL(Hardware Abstraction Layer), 호스트 프로그램을 돌리는 VM, CPU 작업 스케줄러로 나뉜다.

## 알아둘 것

런타임 쪽은 컴파일러와 따로 떼어 쓰기 쉬워서 다른 프로젝트가 가져다 포크하는 경우가 있다.
그런 포크는 보통 `iree/` 디렉터리 이름과 `iree_` 접두사 API를 그대로 남겨 둔다.

- 저장소: <https://github.com/iree-org/iree>
