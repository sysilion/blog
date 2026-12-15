---
title: "ROCm/hrx-system: ROCm 없이 AMD GPU·NPU를 직접 부리는 Loom 컴파일러와 런타임"
date: 2026-12-14T01:03:53+09:00
draft: false
tags: ["amd", "gpu", "npu", "compiler", "runtime", "llm", "오픈소스-분석"]
summary: "AMD의 hrx-system 은 C++ 부분집합과 자체 IR로 CPU·GPU·NPU 커널을 짜서 마이크로초 단위로 JIT 하는 Loom, 그리고 ROCr 없이 드라이버에 직접 붙는 libamdf 를 담은 모노레포다. 메가바이트 단위 SDK에 추론 서버까지 들어 있다."
---

[ROCm/hrx-system](https://github.com/ROCm/hrx-system) 은 AMD ROCm 조직 아래에 있는 모노레포다.
설명은 "HRX: Hip Runtime Extended, and Loom" 한 줄이고, 라이선스는 Apache 2.0(LLVM 예외 포함)이다.
저장소는 2026년 3월 27일에 만들어졌고, 이 글을 쓰는 12월 14일 기준 별은 223개, 최신 릴리스는 11월 21일의 `v0.3.0` 이다.

README 상단에 두 가지 단서가 붙어 있다. 하나는 tech preview 라 인터페이스와 지원 타깃이 계속 바뀐다는 것,
다른 하나는 "ROCm 스택의 공식 구성 요소가 아니다"라는 것이다. 조직 이름은 ROCm 인데 ROCm 제품은 아니다.
README 맨 아래에는 "에이전트의 도움을 받아 엔지니어링했다"는 문장도 작게 적혀 있다.

## 무엇이 들어 있나

| 패키지 | 하는 일 |
| --- | --- |
| `loom/` | 언어, 컴파일러, 컴파일러 C API(`loomc`), 도구, 모델 실행과 서빙(`loom-serve`), SDK 패키징 |
| `runtime/` | HAL, VM, CPU 태스크 시스템, 비동기 I/O, 네트워킹, 스토리지, 토크나이저 |
| `libamdf/` | AMD GPU·NPU 네이티브 접근. 장치 정보, 메모리, 큐, OS 연동 |
| `libhrx/` | 네이티브 HRX C API와 [[hip]] 호환 레이어 |
| `docs/reference/amd/` | AMD GPU·NPU 프로그래밍 계약과 실행 메커니즘 문서 |

`runtime/` 은 [[iree]] 에서 갈라져 나왔다. 그래서 소스 경로가 아직 `runtime/src/iree/...` 이고 API 이름도 `iree_` 로 시작한다.
커밋 기록도 IREE 시절부터 이어져서, 저장소 생성일은 2026년 3월인데 가장 오래된 커밋은 2022년 4월이다.
기본 브랜치 커밋은 약 2만 1천 개, 그중 2만 개 이상이 `benvanik` 한 계정에서 나왔다.

## Loom: 언어이자 임베드 가능한 컴파일러

Loom 은 함수, 커널, 커맨드 프로그램, 파이프라인을 하나의 IR로 다룬다.
소스는 C++ 부분집합으로 쓰거나 Loom IR(`.loom` 텍스트, `.loombc` 바이트코드)로 직접 쓴다.
C++ 프런트엔드는 결국 같은 IR로 import 되고, C API로 메모리 안에서 모듈을 조립할 수도 있다.

컴파일 흐름은 README에 이렇게 적혀 있다.

```text
C++ / Loom text / bytecode / in-memory IR
  → link modules and select providers
  → specialize using configuration, shapes, and target facts
  → lower, schedule, allocate, and emit
  → executable artifacts and structured reports
```

컴파일이 빠르다. 커널 하나는 마이크로초에서 밀리초, 모델 프로그램 전체는 초 단위로 컴파일된다고 한다.
컴파일러와 런타임과 추론 서버를 합친 SDK 전체가 xz 압축 기준 약 8MB다.
LLVM에도 ROCm에도 의존하지 않는다. 그래서 AOT 빌드, 모델 로드 시점 JIT, 호출 시점 특수화가 모두 같은 컴파일러로 돈다.
텐서 shape 나 장치 정보를 실행 중에 알게 됐을 때 그 자리에서 특수화한 커널을 다시 뽑아도 부담이 적다.

템플릿 하나에 구현을 여러 개 달 수 있다. 각 구현은 적용 조건을 명시하고, 링크·특수화 단계에서 그때 알려진 사실(facts)로 하나를 고른다.
공통 코드는 이식 가능하게 두고, 특정 타깃에서만 쓰는 명령은 해당 provider 쪽에 넣는 구조다.

출력 형식은 ELF, HSACO, SPIR-V, WebAssembly, 커맨드 프로그램 산출물이다.
HSACO 를 뽑아서 기존 HSA 런타임에 올리거나 SPIR-V 를 내 Vulkan 코드에 넣는 예제(`binding/c/example/emit_amdgpu_hsa.c`, `emit_spirv_vulkan.c`)도 있다.
Loom 의 런타임을 쓰지 않고 컴파일러만 가져다 쓸 수 있다.

작성 도구는 `loom-lint`, `loom-format`, `loom-test`, `loom-benchmark` 가 있다.
정확도 케이스와 벤치마크 워크로드를 프로그램 옆에 선언해 두면 도구가 그걸 들고 특수화와 실행을 돌리고, 사람과 에이전트가 읽을 수 있는 구조화된 리포트를 낸다.
문서에 "Agent-driven kernel development" 워크플로가 따로 있고, 에이전트용 스킬 모음([loom-fun/loom-skills](https://github.com/loom-fun/loom-skills))도 있다.
처음부터 에이전트가 커널을 짜고 검증하는 흐름을 염두에 둔 설계로 보인다.
문서 첫 화면도 Loom IR을 "isomorphic, agent-friendly" 하다고 소개한다.

## 커널 하나 써 보기

[문서의 첫 예제](https://rocm.github.io/hrx-system/loom/getting-started/first-kernel/)는 SAXPY(`y = alpha * x + y`)다.
`saxpy.loom` 파일 하나에 커널, 정확도 검사 케이스, 벤치마크가 같이 들어간다.

```text
// Computes y = alpha * x + y for a runtime-sized f32 vector.
kernel.def export("saxpy_f32") @saxpy_f32(%element_count: index) {
  %unit = index.constant 1 : index
  %workgroup_size = index.constant 256 : index
  %rounding = index.sub %workgroup_size, %unit : index
  %rounded_count = index.add %element_count, %rounding : index
  %workgroups = index.div %rounded_count, %workgroup_size : index
  kernel.launch.config workgroups(%workgroups, %unit, %unit) workgroup_size(%workgroup_size, %unit, %unit) : index
} launch(%element_count: index, %alpha: f32, %x: buffer, %y: buffer) {
  %workgroup = kernel.workgroup.id<x> : index
  %lane = kernel.workitem.id<x> : index
  %workgroup_size = kernel.workgroup.size<x> : index
  %element_index = index.madd %workgroup, %workgroup_size, %lane : index
  %in_bounds = index.cmp ult, %element_index, %element_count : index
  %x_noalias, %y_noalias = buffer.assume.noalias %x, %y : buffer, buffer
  %base = index.constant 0 : offset
  %x_view = buffer.view %x_noalias[%base] : buffer -> view<[%element_count]xf32>
  %y_view = buffer.view %y_noalias[%base] : buffer -> view<[%element_count]xf32>
  scf.if %in_bounds {
    %x_value = view.load %x_view[%element_index] : view<[%element_count]xf32> -> f32
    %y_value = view.load %y_view[%element_index] : view<[%element_count]xf32> -> f32
    %scaled = scalar.mulf<contract> %alpha, %x_value : f32
    %result = scalar.addf<contract> %scaled, %y_value : f32
    view.store %result, %y_view[%element_index] : f32, view<[%element_count]xf32>
  }
  kernel.return
}
check.case public @saxpy_f32_case {
  %element_count = check.param.choice values([1, 255, 256, 257, 1009, 65536]) name("element_count") : index
  %alpha = check.literal value(4.0) : f32
  %x = check.generate.fill value(2.0) : tensor<[%element_count]xf32>
  %y = check.generate.fill value(3.0) : tensor<[%element_count]xf32>
  %expected = check.generate.fill value(11.0) : tensor<[%element_count]xf32>
  kernel.launch @saxpy_f32[%element_count](%element_count, %alpha, %x, %y) : [index](index, f32, tensor<[%element_count]xf32>, tensor<[%element_count]xf32>)
  check.expect.equal actual(%y) expected(%expected) : tensor<[%element_count]xf32>
  check.return
}
check.benchmark<@saxpy_f32_case> @saxpy_f32_64k {element_count = 65536}
```

MLIR을 본 적이 있으면 익숙한 SSA 문법이다. `kernel.def` 는 영역이 둘이다.
앞쪽은 호스트에서 돌며 원소 개수를 보고 워크그룹 수를 정하고, `launch(...)` 뒤쪽이 장치에서 도는 본체다.
`%element_count` 가 두 시그니처에 다 나오는데, Loom 은 호스트 쪽 값을 장치 인자로 알아서 넘겨 주지 않는다. 둘 다 명시해야 한다.
`scalar.mulf<contract>` 는 타깃이 곱셈과 덧셈을 FMA로 합쳐도 된다는 허락이다. 반드시 한 번만 반올림해야 하면 `scalar.fmaf` 를 쓴다.

`check.case` 는 크기 6개짜리 샘플로 펼쳐진다. 255, 256, 257 은 워크그룹 경계 양쪽을 찌르고, 1009 는 긴 꼬리, 65536 은 벤치마크용이다.
`check.benchmark` 는 입력을 다시 만들지 않고 그 케이스의 65536 샘플에 이름만 붙인다. 정확도가 검증된 워크로드만 벤치마크하게 만든 구조다.
별도 호스트 하네스나 벤치마크 프로그램은 없다. 도구가 케이스에 선언된 텐서를 만들고, 커널을 실행하고, 결과를 비교하고, 요청하면 같은 워크로드로 시간을 잰다.

```bash
loom-format --check saxpy.loom   # 공백 검사가 아니라 SSA·타입·launch 시그니처까지 검증
```

문서는 이 예제를 `--device=amdgpu` 로 설명하지만 `--device=vulkan` 으로 바꾸면 NVIDIA GPU 같은 Vulkan 장치에서도 돈다.
같은 커널을 C++ 부분집합으로 쓴 버전도 같은 페이지에 있다.

## 사실(facts)로 특수화하기

Loom 컴파일러는 상수, 동적 shape, 설정값, 저장소 가정, 타깃 프로필을 모두 같은 프로그램 안의 사실로 다룬다.
사실은 SSA 값을 따라 전파된다. 범위, 나누어떨어짐, 2의 거듭제곱 같은 성질이 인덱스 산술을 거쳐도 유지되고, 작성자는 컴파일러가 스스로 알아낼 수 없는 경계에만 가정을 적는다.

```text
config.decl @model.layer_count : %value: index where [range(%value, 1, 256)]
config.decl @model.prefill_batch_size : %value: index where [range(%value, 64, 512), multiple_of(%value, 64), power_of_two(%value)]
```

`config.decl` 은 나중에 누군가 채워야 할 설정값을 선언하면서 조건을 미리 걸어 둔다.
실제 값은 소스의 `config.def`, `--config` 인자, JSON 설정, `loomc` 임베딩 옵션 중 어디서든 들어올 수 있고, 값이 들어오면 조건을 검증한 뒤 그 값에 의존하는 코드를 접는다.
템플릿 provider 선택도 이 사실을 보고 컴파일 시점에 끝난다. 런타임 분기를 남기지 않는다는 게 문서의 설명이다.

[프로그래밍 가이드](https://rocm.github.io/hrx-system/loom/guide/)는 이 개념들을 소스 모듈 → 값과 타입 → 함수 → 버퍼와 뷰 → 벡터 연산 → 커널 → 사실과 특수화 → 검사와 벤치마크 → 커맨드 프로그램 순서로 쌓는다.
재사용 단위로 보면 `func.def`·`template.def` 가 알고리즘 조각, `kernel.def` 가 그 조각을 묶은 실행 단위, `command.def` 가 커널들을 묶은 스케줄 단위다.

## libamdf: ROCr와 XRT를 거치지 않는 장치 접근

AMD GPU를 쓰려면 보통 ROCm(ROCr/HSA 런타임)을 깔고, Ryzen AI NPU([[xdna]])를 쓰려면 XRT를 거친다.
libamdf 는 그 자리를 OS 드라이버 인터페이스로 바로 채운다.

| 실행 영역 | 붙는 드라이버 인터페이스 |
| --- | --- |
| RDNA / CDNA on Linux | KFD, DRM |
| RDNA on WSL | DXG / KMT |
| RDNA on Windows | WDDM / KMT |
| XDNA on Linux | amdxdna DRM |
| XDNA on Windows | MCDM / KMT |

라이브러리는 의도적으로 얇다. 메모리 할당, 장치 정보 조회, 네이티브 큐까지만 제공하고,
GPU 패킷 구성이나 XDNA 실행 파일 로딩·재배치·스케줄링은 위에 있는 런타임(HAL)이 맡는다.
GPU 주소 예약과 물리 메모리 backing 을 분리해서, 프로그램에 박힌 주소를 그대로 둔 채 뒤의 메모리만 교체할 수 있게 한 점이 특이하다.

README가 그리는 그림은 CPU·GPU·NPU를 하나의 패브릭으로 쓰는 것이다.
모델 가중치는 공유 메모리 하나에 두고, GPU 셰이더가 NPU가 원하는 레이아웃으로 가중치 창을 준비하는 동안 NPU는 계산을 하고, 결과는 다시 GPU나 NPU로 바로 넘어간다.
CPU는 제어만 하고 데이터를 중계하지 않는다. Strix Halo 처럼 GPU와 NPU가 한 칩에 같이 들어 있는 APU를 노린 설계다.

## libhrx: HIP 호환 레이어

libhrx 는 같은 공유 런타임 위에 네이티브 C API와 HIP 호환 바인딩을 올린다.
Linux 에서 HIP 바인딩은 `libamdhip64.so` 이름으로 나온다. 기존 HIP 프로그램이 링크하는 라이브러리를 이걸로 바꿔치기하는 방식이다.
ROCm 구현과 호출을 비교하는 passthrough 도구도 들어 있다.

Loom 쪽 컴파일러와 서버는 libhrx 를 거치지 않고 공유 런타임을 직접 쓴다.

## loom-serve: 여러 모델을 한 프로세스에

모델 패키지는 프로그램(소스나 바이트코드), 가중치, JSON 디스크립터(`model.json`)로 이뤄진다.
모델이 자기 구현을 직접 들고 오고, Loom 서비스는 실행·배칭·메모리 상주·스케줄링을 맡는다.
`loom-serve` 는 여기에 OpenAI 호환 HTTP 엔드포인트를 얹는다. 텍스트, 이미지, 임베딩, 음성 인식, 음성 같은 모달리티가 한 프로세스에서 자원을 공유하고, 서버를 재시작하지 않고 모델 구현을 갈아 끼울 수 있다.

문서 첫 화면이 드는 예는 개인 비서다. 음성 인식, 작은 대화 LLM, 음성 합성에서 시작해 이미지 이해, 문서 검색용 임베딩, 이미지 생성, 깊은 조사용 큰 LLM을 하나씩 붙인다.
기능을 하나 늘릴 때마다 실행 중인 서버에 모델 패키지를 하나 더 등록하면 된다.
가중치, 상태, 작업 공간은 하나의 메모리 예산을 나눠 쓴다. 가중치는 필요할 때 올리고, 쓸모 있는 상태는 요청 사이에 남기고, 놀고 있는 메모리는 회수한다.
HTTP로 모델을 drain·resume 하거나 가중치를 상주시키거나 유휴 메모리를 줄이는 것도 서버를 띄운 채로 할 수 있다.

모델 패키지 하나는 대략 이렇게 생겼다. 파일 이름은 관례일 뿐이고 실제 경로는 `model.json` 이 지정한다.

```text
model.json           deployment, source roles, assets and capacities
prepare.loom         cold declarations and parameter interpretation
control.loom         warm request and execution policy
config.loom          model/target specialization inputs
kernel.loom          numerical providers and reusable helpers
tokenizer.json       tokenizer asset, when needed
weights.safetensors  checkpoint selected by preparation policy
```

`prepare.loom` 은 모델을 올릴 때 한 번 도는 준비 프로그램, `control.loom` 은 요청마다 도는 제어 프로그램이다. 둘 다 Loom 의 VM 위에서 돌고, 실제 수치 연산은 `kernel.loom` 의 커널로 넘긴다.
토크나이징, 샘플링, 채팅 템플릿 같은 정책까지 모델 소스가 들고 있어서, 기존 모달리티에 맞는 새 모델을 추가할 때 서버의 C 코드는 건드리지 않는다.

설치는 파이썬 [[wheel]] 하나다. Python 3.12 이상, Linux x86-64([[glibc]] 2.39 이상, Ubuntu 24.04 기준) 또는 Windows 11 x86-64가 필요하다.
ROCm SDK는 필요 없고, 장치 접근 권한만 있으면 된다.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install 'hrx-loom[hf]'

# 문서 첫 화면의 퀵스타트: Qwen2.5 0.5B 를 AMD GPU에서 서빙
loom-fetch huggingface:loom-fun/bartowski-Qwen2.5-0.5B-Instruct-loom
loom-serve --model=Qwen/Qwen2.5-0.5B-Instruct --device=amdgpu
# {"event":"ready","address":"127.0.0.1:8080","models":1}
```

다른 터미널에서 OpenAI 형식 그대로 요청한다.

```bash
curl -fsS localhost:8080/v1/chat/completions \
  --json '{"model":"Qwen/Qwen2.5-0.5B-Instruct",
           "messages":[{"role":"user","content":"Hi!"}]}'
```

`loom-fetch --list` 는 SDK 릴리스에 고정된 모델 카탈로그를 보여 준다.
Hugging Face 의 [loom-fun](https://huggingface.co/loom-fun) 에 커뮤니티 포팅 모델(예: `unsloth-Qwen3-0.6B-loom`)이 올라와 있고,
이미 받아 둔 GGUF 파일이 있으면 `--origin=checkpoint=<경로>` 로 넘겨서 SHA-256 검증만 하고 재사용할 수 있다.

## 지원 타깃

[타깃 문서](https://rocm.github.io/hrx-system/loom/targets/) 기준 주력은 RDNA 3, RDNA 3.5, RDNA 4, CDNA 3, CDNA 4 다.

| 계열 | 아키텍처 | 정확도 | 성능 |
| --- | --- | --- | --- |
| RDNA 3 / 3.5 / 4 | gfx1100~1103, gfx1150~1153, gfx1200·1201 | Broad | Tuned |
| CDNA 3 / 4 | gfx940~942, gfx950 | Broad | Tuned |
| CDNA 2, CDNA 5(MI450), GFX11.7 | gfx90a, gfx1250·1251, gfx1170~1172 | Focused | Baseline |
| XDNA 2 / AIE2P | Strix, Strix Halo, Krackan | Focused | Baseline |

GCN, CDNA 1, RDNA 1·2 는 네이티브 컴파일 경로가 없다. 이 경우 Vulkan 1.3 장치라면 SPIR-V 경로로 돌릴 수 있다.
CPU 실행과 Vulkan 실행도 같은 HAL 위에 있어서, AMD가 아닌 GPU도 Vulkan으로는 쓸 수 있다.
다만 문서가 짚듯 SDK를 깔았다고 모든 모델이 모든 타깃에서 도는 건 아니다. 모델이 그 장치용 프로그램을 들고 있어야 한다.

## 읽고 나서

AMD GPU에서 무언가를 돌리려면 ROCm 설치부터 막히는 경우가 많았다. 지원 GPU 목록, 커널 드라이버 버전, 수 GB짜리 패키지를 다 맞춰야 했다.
hrx-system 은 그 의존을 통째로 걷어내고 OS 드라이버에 바로 붙는 길을 택했다. pip 한 줄로 컴파일러와 서버가 같이 깔리는 건 확실히 편하다.

반면 아직 tech preview 이고, 2만 커밋 대부분이 한 사람(과 그 사람의 에이전트)에게서 나왔다.
공식 ROCm 구성 요소가 아니라는 단서도 붙어 있다. 당장 프로덕션에 올릴 물건은 아니고, Strix Halo 같은 APU에서 GPU와 NPU를 같이 쓰는 실험을 해 보고 싶다면 지금 가장 손이 덜 가는 출발점이다.
NPU 쪽 성능이 아직 Baseline 이라 그 실험의 결과가 어떨지는 직접 돌려 봐야 안다.

## 참고

- 저장소: <https://github.com/ROCm/hrx-system>
- 문서: <https://rocm.github.io/hrx-system/loom/>
- 모델 실행 가이드: <https://loom-fun.github.io/loom-dev/>
- 재사용 커널·모델 라이브러리: <https://github.com/ROCm/hrx-loom-library>
