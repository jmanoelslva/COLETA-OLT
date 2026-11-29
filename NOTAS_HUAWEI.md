# Huawei MA5600T/MA5800 (GPON) — notas da CLI

**Driver preparado sem OLT real.** Parsers escritos pelo formato documentado da
CLI e testados com uma OLT fictícia (`tests/fixtures/huawei_*.txt`, marcadas
"FICTÍCIO"). Antes de usar em produção: capturar as saídas reais com
`tools/olt_sessao.py`, trocar as fixtures e ajustar os parsers.

Nenhuma OLT Huawei está cadastrada nos Controllr consultados; deles só veio o
modelo de configuração padrão (sintaxe `interface gpon F/S`, ONT por `PORTA ID`).

## Acesso (esperado)

- SSH (22). `User name:` / `User password:` no shell → `>` → `enable` → `#` →
  `config` → `(config)#` → `interface gpon F/S` → `(config-if-gpon-F/S)#`.
- Paginação `---- More ( Press 'Q' to quit ) ----`: tratada como na C-DATA.
- Parâmetros opcionais pedem Enter: `{ <cr>|ontid<U><0,255> }:` — a sessão
  responde sozinha (`CONFIRMA_OPCIONAIS`).
- Erros: `% Unknown command`, `% Parameter error`, `Failure: ...`.
- Portas começam em 0 (`0/1/0`): o cadastro aceita a porta 0 só para Huawei.

## Comandos usados

| Comando | Modo | O que traz |
|---|---|---|
| `display ont info summary F/S/P` | config | Estado, última subida/queda e causa (`dying-gasp`, `LOSi/LOBi`); serial (16 hex), modelo, distância, RX/TX e descrição |
| `display ont optical-info P all` | interface gpon | RX/TX na ONU, RX na OLT, temperatura, tensão e corrente |
| `display version` | config | Versão, produto e uptime |

Serial: `48575443A1B2C3D4` → `HWTCA1B2C3D4` (4 primeiros bytes em ASCII, como no Controllr).

## A conferir na OLT real

1. Formato exato do `display ont info summary` (versões antigas do MA5600T não têm o comando).
2. Se o `optical-info` aceita `all` na versão da OLT.
3. Hora com fuso no `UpTime/DownTime` (o parser ignora o sufixo `+08:00`).
4. CPU (`display cpu F/S` da controladora), temperatura e SFP das portas: não coletados ainda.
