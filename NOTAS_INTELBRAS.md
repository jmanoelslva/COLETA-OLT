# Intelbras OLT 8820i (GPON) — notas da CLI

Levantado do manual do usuário (OLT 8820 I, rev. 01/21) e conferido em
29/11/2026 numa 8820i em produção (firmware 2.106, 244 ONUs em 5 PONs).
Saídas reais em `tools/capturas/` (fora do Git).

## Acesso

- **Telnet** (porta 23) recomendado: o SSH desta OLT (OpenSSH 7.3) é lento.
  `telnetlib` saiu do Python 3.13; `tools/olt_sessao.py` tem um cliente
  Telnet mínimo (`OLT_PROTO=telnet` no `olt_teste.env`).
- Login `login:` / `Password:`, depois banner com avisos e prompt
  `intelbras-olt>`. Sem `enable`/`config`: tudo no mesmo nível.
- Avisos no login: `(!) Warning, there are N active alarms`,
  `(!) The firmware images are differents...`,
  `(!) Warning, some connections was closed to improve memory`.
- **Sem paginação**: `alarm show` (153 linhas) veio de uma vez.
- Com a CPU alta a OLT segura o comando e escreve antes da saída
  `The OLT system is processing, waiting to execute command...`
  (`session command-wait on`). O parser precisa ignorar essa linha.
- Timeout da sessão: 10 min por padrão. Sessão que cai sem `logout` fica
  listada em `session connections show` até expirar.
- Hora da OLT é local (BRT), sem fuso no texto: `2026-11-29 12:40:05`.
- 8 PONs (1–8), ONU de 1 a 128 por PON.
- Sintaxe `objeto ação` (`onu status`, `alarm show`), não `show ...`.

## Comandos (todos de 1 a 3 s)

| Comando | O que traz |
|---|---|
| `onu status gpon <p>` | **Tabela por ONU** (3 s para 61 ONUs): ID, serial sem vendor (`91D92894`), OperStatus `Active`/`Inactive`, OMCI, **RX na OLT e RX na ONU** (`-33.98 dBm`), distância em km (`0.818`), GPON ONU Status, uptime `d:h:m:s`, auto. Inativa: tudo `-` e o **motivo** na coluna GPON ONU Status (`DGI`, `LOAMI+LOFI`, `LOAMI+LOFI+LOSI`). Rodapé `Configured ONUs: 61, Active ONUs = 56` e `OLT total configured = 244` |
| `onu status gpon <p> onu <id>` | A mesma linha para uma ONU |
| `onu status gpon <p> details` | **Usado pelo coletor** (~6 s): além do acima, TX da ONU, TX da OLT, tensão (V), bias (mA), temperatura (°C) e LAN da ONU. Mesmos dados que o Controllr mostra |
| `onu inventory gpon <p>` | Só ONUs **ativas**: vendor (`DACM`, `ZTEG`, `xPON`), modelo, versão de hardware e de firmware. Colunas coladas (`DM986-100 825.8016.00`): ler por posição das `====` |
| `onu show gpon <p> onu <id>` | Serial completo (`DACM91D92894`), modelo (`NULL` se inativa), ME profile. Inativa vem com `% ONU is not active` antes |
| `onu show gpon <p>` | Posições livres e seriais descobertos não provisionados |
| `onu description show` | Descrição por ONU. **Vazia nesta OLT** (ninguém cadastra) |
| `alarm show` | `Alarm Count`/`History Count`, alarmes **ativos** e **histórico**: Num, AlarmType (`Dying Gasp`, `Loss of Signal`, `Power Optical`, `System`), ResourceId (`gpon 4 onu 13`), Info (`DGi`, `LOSi+LOFi+LOAMi`, `-30dBm`), severidade, data |
| `alarm show onu` | Limites (`Rx Power Low : -28.0 dBm`, `High: -8.0 dBm`) e alarmes de potência por ONU |
| `shelfctrl monitor` | Uptime (`134 days, 21 hours, 23 minutes`), 2 sensores (°C), leitura `Normal`, 3 fans `Detected` |
| `card stats` | CPU idle/usage, memória %/total/livre (KB), status (`1 - OK`), uptime, versão |
| `olt show port` | SFP de cada PON: temperatura, tensão, bias, TX, RX, `OK`/`SFP is Not Present` |
| `sfp show gpon <p>` | Fabricante, part number, serial e data do SFP |
| `firmware show` | Versão ativa (`2.106`), imagem ativa e versão da outra partição |
| `session connections show` | Sessões abertas (usuário, telnet/ssh, uptime, ociosidade) |

## Comandos a evitar

- `onu show refresh` — refaz a descoberta de ONUs nas PONs.
- `alarm clear` — apaga os alarmes ativos e o histórico.
- `onu statistics` — saída enorme, sem valor para o coletor.
- `tools/olt_sessao.py` só deixa passar os comandos da tabela acima.

## Diferenças para C-DATA e Datacom

- Uma chamada por porta já traz status, **RX na ONU e na OLT**, distância e
  **motivo da queda** da ONU inativa. Não precisa de rodízio por ONU
  (Datacom) nem de `ddm-info` (C-DATA).
- IDs de ONU começam em 1. O serial do `onu status` vem sem o prefixo do
  fabricante. Serial completo = coluna Vendor ID + Serial do `onu inventory`
  (só ONUs ativas). ONU inativa nunca vista ativa fica com 8 caracteres.
- Sem nome do cliente na OLT: a descrição fica vazia na prática.
- O histórico de alarmes guarda só 100 entradas (aqui 92 eram
  `Power Optical`): ler a cada 5 min e comparar com a leitura anterior.
- Motivo da queda: `DGI` = dying gasp (energia); `LOSI` = sem sinal (fibra);
  `LOFI`/`LOAMI` sem `LOSI` = perda de quadro/OAM, sinal presente.

## Como o coletor usa (coletor/intelbras/)

| Coleta | Comandos | Tempo (244 ONUs, 5 PONs) |
|---|---|---|
| Alarmes | `alarm show` | ~1 s |
| Equipamento | `card stats`, `shelfctrl monitor`, `firmware show`, `olt show port`; `sfp show gpon <p>` a cada 6 h | ~7 s |
| ONUs | `onu description show`; por PON `onu status gpon <p>` e `onu inventory gpon <p>` | ~31 s |
| ONU sob demanda | `onu status gpon <p> onu <id>`, `onu inventory gpon <p> onu <id>` | ~2 s |

- Não há ciclo de "sinal na OLT": o RX na OLT vem no `onu status`.
- Alarmes: o histórico vira evento com a data em que o alarme surgiu; o que
  some da lista de ativos vira "normalizou" com a hora da leitura.
- Severidade: a do catálogo (`coletor/alarmes.py`); a da OLT só para tipo
  desconhecido (a OLT marca `Power Optical` como Critical).
- Hora: assume UTC−3.

## Pendências

- Ver se o histórico (100 entradas) perde alarmes entre leituras em hora de
  muitos `Power Optical`.
