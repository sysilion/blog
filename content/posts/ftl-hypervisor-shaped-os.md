---
title: "FTL: 커널은 하이퍼바이저처럼 작게, Linux는 라이브러리로"
date: 2026-12-07T18:20:22+09:00
draft: false
tags: ["os", "rust", "kernel", "linux", "오픈소스-분석"]
summary: "nuta/ftl 은 클라우드용 새 OS다. 커널 syscall 은 44개뿐이고, 프로세스·VFS·TCP 같은 Linux 기능은 프로세스 주소 공간에 함께 올라간 유저스페이스 라이브러리가 처리한다."
---

[nuta/ftl](https://github.com/nuta/ftl) 은 클라우드에서 Linux/BSD/Illumos 를 대신하겠다는 Rust 운영체제다.
Rust 로 Linux 호환 커널 Kerla 를 만들었던 Seiya Nuta 가 2026년 1월에 시작했고, 11월에 0.3.0 이 나왔다.
README 에 따르면 공식 사이트 ftl-os.org 도 Google Compute Engine 위의 FTL 이 서빙한다.

Linux 바이너리를 그대로 돌리는데 커널은 Linux 를 전혀 모른다는 설명이 이상해서 코드를 읽어 봤다.

## 커널 syscall 44개

`kernel/src/syscall.rs` 의 디스패처는 `match` 한 개다. 갈래가 44개다.

```rust
Some(Syscall::VmoCreateZeroed) => crate::vmobject::sys_vmo_create_zeroed(&thread, &regs),
Some(Syscall::VmSpaceMap)      => crate::vmspace::sys_vmspace_map(&thread, &regs),
Some(Syscall::ThreadCreate)    => crate::thread::sys_thread_create(&thread, &regs),
Some(Syscall::NicSend)         => crate::nic::sys_nic_send(&thread, &regs),
Some(Syscall::PollWait)        => crate::poll::sys_poll_wait(&thread, &regs),
Some(Syscall::QuotaLimit)      => crate::quota::sys_quota_limit(&thread, &regs),
...
```

묶어 보면 메모리 객체(VMO), 주소 공간(vmspace), 스레드, 가상 NIC, poll, 핸들, 시간·난수·콘솔, 쿼터다.
`open` 도 `fork` 도 없고, 파일이나 프로세스나 소켓이라는 개념이 커널에 아예 없다.

README 는 이걸 "hypervisor-shaped kernel interface" 라고 부른다. 커널은 하드웨어를 쪼개 나눠 주기만 하고, 인터페이스도 virtio 를 닮았다.
그렇다고 VT-x 같은 하드웨어 가상화를 쓰지는 않는다. 평범한 유저 모드 프로세스에서 난 syscall 과 예외를 받아 넘긴다.

## Linux syscall 이 가는 길

Linux 기능은 `system/linux/` 에 있다. README 가 userspace OS 라고 부르는 라이브러리이고, [[exokernel]] 의 library OS 와 같은 구조다.
`syscall/` 아래에 `clone`, `execve`, `mmap`, `epoll_wait`, `futex`, `accept4` 같은 syscall 이 파일 하나에 하나씩, 117개 있다.
`vfs/` 에는 tmpfs, devfs, procfs, pipe, tty, eventfd 가, `net/` 에는 직접 짠 TCP/UDP 스택이 있다.

그러면 Linux 프로세스가 `syscall` 명령을 실행했을 때 어떻게 이 라이브러리로 가는가. 답은 스레드를 만들 때 정해진다.
`system/linux/src/thread.rs` 는 Linux 스레드마다 커널 스레드를 만들면서 진입점 두 개와 전용 스택을 넘긴다.

```rust
let syscall_pc = crate::arch::syscall_handler as *const () as usize;
let fault_pc = crate::arch::fault_handler as *const () as usize;
ftl::thread::Thread::create(vm.quota(), vm.vmspace(), syscall_pc, fault_pc, system_sp)?;
```

커널의 `syscall_handler`(`kernel/src/arch/x64/syscall.rs`)는 사용자 RIP 와 RSP 를 이 전용 스택에 적어 두고,
`sysret` 으로 같은 스레드를 `syscall_pc` 에서 다시 출발시킨다. 컨텍스트 스위치도 다른 프로세스도 없다.
시그널 핸들러로 점프하는 것과 비슷하다.

이게 되려면 라이브러리 코드가 Linux 프로세스 주소 공간 안에 있어야 한다. `vm.rs` 는 새 프로세스의 vmspace 를
라이브러리가 올라가 있는 루트 vmspace 에서 복제(`root_vmspace.try_clone`)해 만든다. 앱의 `mmap` 은 `USER_END` 아래로만 잡혀서 라이브러리 영역과 겹치지 않는다.

페이지 폴트도 같은 길로 온다. `fault.rs` 는 커널이 넘긴 폴트를 lazy 할당으로 해결하거나,
안 되면 `SIGSEGV`/`SIGFPE`/`SIGILL` 로 바꿔 프로세스에 보낸다. 0.2.0 체인지로그의 "userspace page fault handling" 이 이 부분이다.

## gVisor, WSL1 과 비교

남의 ABI 를 흉내 내는 것 자체는 오래된 기법이다. WSL1, FreeBSD 의 Linuxulator, OSv 가 다 하는데, 이들은 호환 계층이 커널 안에 있다.
[[gvisor]] 는 호환 계층을 커널 밖으로 뺐지만 Sentry 라는 별도 프로세스가 syscall 을 가로채 처리한다.

FTL 은 호환 계층을 커널 밖에 두면서 별도 프로세스도 쓰지 않는다. syscall 하나 처리하는 데 드는 비용은 커널 진입과 `sysret` 한 번씩이다.
커널이 Linux 를 모르니 공격 표면은 syscall 44개로 줄어든다. 라이브러리에 버그가 있어도 망가지는 건 그 컨테이너뿐이다.

컨테이너마다 라이브러리가 따로 뜨므로, Linux 계층을 고친 빌드로 새 컨테이너를 띄우면 그 컨테이너만 OS 가 바뀐다. 커널 재부팅은 필요 없다.
README 는 더 나아가 라이브러리를 직접 고쳐 [[unikernel]] 같은 앱 전용 OS 를 만드는 쓰임새도 내세운다.

## 아직 없는 것

`drivers/` 에는 `virtio_net` 하나뿐이다. 블록 디바이스 드라이버가 없으니 디스크 파일시스템도 없다.
파일은 부팅 때 initrd 로 받은 CPIO 아카이브(`initfs.rs`)와 메모리 기반 tmpfs 가 전부다. 아키텍처는 x86-64 만 있다.
0.3.0 에서는 Firecracker 지원(kvmclock, virtio-mmio, 커맨드라인 고정 IP)이 들어왔다.
디스크 없이 네트워크만 쓰는 microVM 워크로드부터 노리는 것으로 보인다.

README 에 planned 로 적힌 interceptor 는 웹 프레임워크의 미들웨어처럼 OS 동작 중간에 끼어드는 기능이다.
rate limit, 보안 감사, 패킷 라우팅, 라이브 패치를 이걸로 하겠다고 하는데 코드는 아직 없다.

## 돌려 보기

```bash
brew install rustup qemu
git clone https://github.com/nuta/ftl && cd ftl
./run.sh                                   # 기본은 /bin/easybox httpd
./run.sh "/bin/easybox echo Hello World"
```

`run.sh` 는 QEMU microvm 머신에 커널(`ftl.elf`)과 Linux 계층(`system.elf`, initrd 로 전달)을 올린다.
호스트 `127.0.0.1:30080` 이 게스트 80번으로 포워딩되고, 패킷은 `network.pcap` 에 떨어진다.
`easybox` 는 busybox 비슷한 데모 유틸리티 묶음이다. e2e 테스트는 `tests/` 에 TypeScript(bun)로 있다.

## 감상

교육용 OS 를 여러 번 만든 사람의 코드라 읽기 편하다. syscall 하나에 파일 하나이고, 커널 디스패처가 한 화면에 들어온다.
커널을 작게 두고 OS 기능을 라이브러리로 미는 발상은 Exokernel 논문(1995) 때부터 있었다.
FTL 에서 새로웠던 건 그 라이브러리를 프로세스 주소 공간에 같이 올리고 `sysret` 한 번으로 넘어가게 만든 부분이다.
블록 드라이버나 다른 아키텍처가 붙으면 다시 볼 생각이다.
