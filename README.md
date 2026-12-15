# BalaC-Plus Simulator

M5Stack BalaC-Plus의 자력 기립과 2륜 밸런싱 제어를 실험하기 위한 HTML/JavaScript 시뮬레이터입니다.

## 실행 방법

1. 저장소를 다운로드하거나 `git clone https://github.com/moosimblue/BalaC-Plus-Simulator.git` 으로 복제합니다.
2. 브라우저에서 `index.html`을 엽니다.
3. PID, 기립 동작, 센서 및 물리 환경을 조정하고 시작 버튼을 누릅니다.

별도 빌드나 패키지 설치가 필요 없습니다. 3D 렌더링은 three.js r122를 CDN에서 로드하며, 로드할 수 없는 경우 2D 측면 렌더링을 사용합니다.

## 주요 기능

- 1ms 물리 계산, 5ms MPU·PID 제어 (200Hz)
- MPU 동적 가속도, 노이즈, 바이어스, 자이로 포화 및 자세 추정
- 자력 기립, 가속·역제동·PID 전환, 좌우 독립 모터 제어
- 질량, 무게중심, 본체 형상, 마찰계수 및 모터 특성 설정
- JavaScript 경량 MLP (기본 9-32-16-2, 882개 파라미터) 기반 PID 및 기립 파라미터 탐색, Web Worker 병렬 평가
- 기립 후 주행 안정화까지 평가, CSV 및 학습 체크포인트 저장

## 버전

- `index.html`: 최신 v14 실행 파일
- `versions/`: 보관된 이전 버전 및 v14 원본
- `CHANGELOG.md`: 주요 변경 이력

## 참고 및 한계

- [M5Stack BalaC-Plus](https://docs.m5stack.com/en/app/BalaC-Plus)
- 실험 모델의 마찰, 질량 분포, 모터 속도, 보조 지지대 등은 조정 가능한 가정값입니다. 실제 제품의 실측 파라미터나 기립 성공을 보장하지 않습니다.
- 기본 PID 주기는 5ms로 고정되어 있습니다.
- 학습 최고 점수와 독립 검증을 거쳐 선정된 후보의 점수는 다를 수 있습니다.
