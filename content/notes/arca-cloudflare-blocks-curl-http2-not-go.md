---
title: "arca.live 는 같은 curl 이라도 HTTP/2 면 막고 HTTP/1.1 이면 통과시킨다"
date: 2026-11-17T17:28:16+09:00
draft: false
tags: ["크롤링", "cloudflare", "go", "http2"]
summary: "브라우저 UA를 넣은 curl 은 HTTP/2 에서 403, --http1.1 에서 200. Go net/http 는 UA만 넣으면 둘 다 200."
---

## 무슨 일이

arca.live 읽기 라이브러리(`arcalive`)를 Go로 만들면서, Cloudflare에 막히는 쪽 역할을 할 Fetcher로 표준 `net/http`를 골랐다.
[[arca-cloudflare-curl-cffi|지난번 노트]]에서 curl이 403을 받았으니 Go도 막힐 줄 알았다.
그런데 크롬 UA를 넣은 `net/http`는 200을 받았고, 폴백 테스트가 실패했다.

## 원인

조합을 나눠서 세 번씩 돌렸고 결과는 매번 같았다.

| 클라이언트 | UA 없음 | 크롬 UA |
| --- | --- | --- |
| curl 8.7.1, HTTP/2 | 403 | 403 |
| curl 8.7.1, `--http1.1` | 403 | 200 |
| Go 1.27 `net/http`, HTTP/2 | 403 | 200 |
| Go 1.27 `net/http`, HTTP/1.1 | 403 | 200 |

curl은 두 경우 모두 TLS 스택(LibreSSL)이 같은데 HTTP/2로 갈 때만 막힌다. 판정은 [[http2-fingerprinting|HTTP/2 지문]]에서 갈렸다.
Go의 [[tls-fingerprinting|TLS 지문]]도 크롬과 다르지만 통과했다.
UA가 없으면 어느 조합이든 403이라 [[user-agent|User-Agent]]도 판정에 들어간다.
지난 노트의 "헤더는 상관없었다"는 curl HTTP/2 조합만 보고 내린 결론이었다.

## 재현

```bash
UA="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36"
curl -s -o /dev/null -w '%{http_code}\n' --http2   -A "$UA" https://arca.live/b/genshin   # 403
curl -s -o /dev/null -w '%{http_code}\n' --http1.1 -A "$UA" https://arca.live/b/genshin   # 200
curl -s -o /dev/null -w '%{http_code}\n' --http1.1         https://arca.live/b/genshin   # 403
```

```go
req, _ := http.NewRequest("GET", "https://arca.live/b/genshin", nil)
req.Header.Set("User-Agent", ua) // 빼면 403
resp, _ := http.DefaultClient.Do(req) // 200, HTTP/2.0
```

## 그래서

라이브러리 기본 Fetcher는 크롬 지문을 통째로 흉내내는 `tls-client`로 두었다. Go 표준 클라이언트가 지금 통과하는 건 운이 좋은 쪽이라 기대지 않는다.
폴백 테스트의 "막히는 Fetcher"는 UA를 비운 `net/http`로 바꿨다.

## 한 줄

Cloudflare 403을 만나면 TLS 라이브러리부터 바꾸지 말고 `--http1.1` 과 UA 유무를 먼저 나눠 돌려 본다.
