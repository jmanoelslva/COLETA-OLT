# Changelog

Todas as mudanças relevantes deste projeto são registradas aqui.

O formato é baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/),
e este projeto adere ao [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [Não lançado]

## [1.12.0] - 2026-12-23

### Adicionado

- **Faixas de sinal na integração:** `GET /api/integracao/limites` devolve as faixas configuradas (`rx_*`), para o app técnico usar o mesmo limite de sinal crítico.

### Corrigido

- **Tela da ONU:** passar o mouse ou o dedo no gráfico "Sinal no tempo" derrubava a tela ("Esta tela falhou ao abrir")
  em ONU sem leitura de "Sinal na OLT".
- **Tela de erro:** trocar de tela pelo menu limpa o aviso, sem precisar recarregar.
- **Coleta perdida por mensagem da OLT:** aviso espontâneo ("ONT online", "User ... log in") depois do prompt não
  prende mais a coleta por até 180 s.
- **Diagnóstico sem resposta:** o Início e as Ocorrências avisam quais OLTs não responderam, em vez de "Nenhum problema".
- **Queda em massa sem motivo (EPON):** várias ONUs da mesma PON caindo juntas geram ocorrência.
- **C-DATA:** leitura zerada de ONU iniciando (RX -30 dBm, tensão 0 V) conta como sem leitura.
- **ONUs no celular:** a lista e os filtros não encostam mais na borda direita.
- **ONU trocada:** gráfico, último sinal e média de 7 dias usam só as leituras da ONU atual; na ZTE, o nome e a
  distância do cliente anterior são apagados.
- **Troca rápida de PON:** resposta atrasada da porta anterior é descartada.
- **Falha momentânea:** os dados continuam na tela, com aviso de que podem estar desatualizados.
- **Configurações:** campo em branco é recusado (antes era salvo como 0).

## [1.11.0] - 2026-12-12

### Adicionado

- **Integração:** `/api/integracao/onu` devolve em `pon` o TX do SFP da porta PON (`tx`, dBm) e a hora da leitura
  (`tx_em`).

### Alterado

- **Instalador (Nginx):** vhost com `http2 on;` no lugar de `listen ... http2`, que gera aviso desde o Nginx 1.25.1;
  em Nginx mais antigo o instalador volta para a forma anterior.

### Corrigido

- **Sessão caída:** quando a OLT já fechou a conexão reaproveitada ("OLT encerrou a sessão"), a coleta refaz uma
  vez com conexão nova em vez de perder o ciclo.
- **Timeout esperando o prompt:** o erro traz a última linha recebida e o tamanho da saída, para achar a causa.

## [1.10.0] - 2026-12-02

### Adicionado

- **Portas LAN da ONU** na C-DATA, Datacom, ZTE e VSOL: estado de cada porta (conectada ou sem cabo), velocidade e
  duplex negociados (tipo GE/FE na C-DATA). Porta Gigabit abaixo de 1000 Mbps ou em half duplex fica em atenção.
  Lidas sozinhas ao abrir a ONU e no "Ler agora na OLT"; ONU offline devolve a última leitura, que some na troca da
  ONU. Comandos: C-DATA `show ont port state <pon> <onu> eth all`; Datacom `show interface gpon 1/1/<pon> onu <onu>
  ethernet`; ZTE `show gpon remote-onu interface eth gpon_onu-<shelf>/<slot>/<pon>:<onu>`; VSOL `show onu <onu> eth`
  em `interface gpon 0/<pon>`. Rotas `POST /api/olts/<id>/onus/<pon>/<onu>/portas` e `POST /api/integracao/onu/portas`.
- **ZTE:** as 10 últimas entradas e saídas do `show gpon onu detail-info` viram quedas e voltas no histórico da ONU
  e ficam na ONU (`historico_olt`) para o app técnico. A mesma queda vinda do histórico de alarmes (até 3 min de
  diferença) não se repete; o alarme, com hora exata, prevalece.
- **Identificação da ONU:** motivo da última queda, última queda, última subida, última falta de energia e tempo
  online, cada um em sua linha; tempo online em dias, horas, minutos e segundos.

### Alterado

- **Instalador:** espera a porta liberar depois de parar o serviço; erro em repositório de terceiros no `apt` vira
  aviso; em qualquer erro o serviço volta a subir com a versão anterior.

### Removido

- Nota "O fundo mostra as faixas de crítico e atenção do sinal na ONU." do gráfico de sinal.

### Corrigido

- **C-DATA:** RX na OLT "-inf" (OLT não mediu a ONU) vira sem leitura. Antes o diagnóstico mostrava "RX OLT perde
  inf dB a mais que o RX ONU".
- **ZTE:** última falta de energia preenchida pela saída `DyingGasp` mais recente; motivo da última queda é o da queda
  mais recente (antes mantinha o primeiro gravado); tempo online aceita dias.
- **Celular:** puxar para atualizar recarregava a página inteira (tela branca) e disparava com pouco arraste; agora
  recarrega só os dados, com o gesto do app técnico. Erro ao montar uma tela mostra "Recarregar" em vez de tela branca.

### Segurança

- **Dependências:** mínimos fastapi 0.162 e starlette 1.10 (correções do starlette).

## [1.9.3] - 2026-11-30

### Corrigido

- **Datacom:** leitura de uma posição sem ONU (trocada ou removida) responde 404 "a ONU P/N não existe mais
  na OLT" em vez de erro 502 da OLT (`syntax error: incomplete path`).

## [1.9.2] - 2026-11-30

### Corrigido

- Editar cadastro da OLT a qualquer momento: lápis no topo da tela da OLT (só admin). Antes o link só
  aparecia depois da primeira leitura do equipamento, e uma OLT cadastrada com IP errado ficava sem edição.
- Cartões da lista de OLTs: nome e modelo em uma linha (nome longo termina em reticências e aparece inteiro
  ao passar o mouse), o percentual não sai mais do cartão e os cartões têm a mesma altura; "1 outro" no singular.

## [1.9.1] - 2026-11-30

### Alterado

- Documentação, exemplos de vhost e instalador sem nome de empresa: exemplos em `exemplo.com.br` e
  `/opt/<empresa>-tecnico`; no modo de domínio próprio, o instalador pede o domínio sem sugerir um.

### Corrigido

- Instalação dentro do app técnico: o instalador não reconhecia o include em `/opt/coletor-olt/config/web/`
  e não recarregava o servidor web, então `/olt/` abria o app técnico em vez do coletor.

## [1.9.0] - 2026-11-30

### Corrigido

- Botões de opção (rádio) esticados em oval: a altura mínima dos campos valia também para eles.
- Faixa de 4 px acima das abas fixas deixava o conteúdo aparecer ao rolar.
- Busca com contorno duplicado: a regra geral dos campos passava por cima da moldura da busca.

### Alterado

- Interface no padrão do app técnico: cor de ação da empresa (lida do app técnico do servidor pelo
  instalador, `COLETOR_COR_MARCA`, entregue em `/api/saude`), abas e filtros no trilho cinza com a opção
  ativa em destaque, botões e campos de 48 px, folha com fundo desfocado, interruptor 40×24, cores de base
  e de estado iguais às do app, foco do teclado na cor de ação, nenhum texto abaixo de 12 px e sem caixa alta.
- Fonte Inter e IBM Plex Mono servidas pelo próprio coletor (sem Google Fonts); título da página "Coletor de OLTs".
- Aviso no rodapé ao salvar o cadastro de OLT e as Configurações; nas Configurações, com Desfazer.
- Filtros de Ocorrências, Alarmes e ONUs com a contagem em destaque em cima e o nome embaixo.
- Barras das PONs na lista de OLTs do Início ocupam a linha toda.
- Nomes com hífen (OLT-CRC, C-DATA): hífen na altura das maiúsculas e espaçamento mais justo.
- Nome da empresa no menu e chaves de tema, modo sol e texto grande tirados do app técnico do servidor
  (`COLETOR_TECNICO_SLUG`, entregue em `/api/saude`): o coletor não traz mais o nome de uma empresa fixo.
- ONU: média de 7 dias, atenuação, TX e temperatura em grade (nome em cima, valor embaixo); variação
  zero aparece como "estável".
- Gráfico de sinal desenhado na largura real da tela: letras e linhas no tamanho certo no celular, com
  menos datas no eixo; período em largura total no celular.
- Painel "Atualizar da OLT agora" com as opções em linhas de toque e Coletar na largura toda.
- Botão Filtros e PON escolhida no padrão claro com borda na cor de ação; links de seção na cor de ação;
  cartão sozinho na última linha do Equipamento ocupa a linha toda; números com vírgula decimal.
- Configuração em `/opt/coletor-olt/config/` (era `/etc/coletor-olt`): `coletor.env`, `install.conf`, `web/`
  e `htpasswd`. O instalador move os arquivos e apaga a pasta antiga; acha o app técnico em
  `/opt/<empresa>-tecnico/config/` (ou em `/etc`, nas versões antigas).
- Dados (banco, `chave.key`, `known_hosts`) em `/opt/coletor-olt/dados/` (era `/var/lib/coletor-olt`):
  tudo do coletor numa pasta só. O instalador move com o serviço parado.

## [1.8.0] - 2026-11-29

### Alterado

- Interface refeita do zero, com menu: lateral no computador e barra de navegação embaixo no celular
  (Início, Ocorrências, OLTs, Buscar e Ajustes).
- Início: quatro números (online, offline por causa, sem sinal, alarmes graves), as cinco ocorrências
  mais graves com a ação sugerida e as OLTs em linhas com a cor de cada PON. O cartão Offline mostra uma
  barra dividida por causa (energia, sem sinal, outros) com legenda.
- Ocorrências (nova): tudo que pede ação em todas as OLTs, filtrado por críticas, maiores e ONUs;
  o menu mostra quantas há.
- OLTs (nova) com os cartões de cada OLT e Cadastrar OLT; Buscar (nova) para cliente ou serial.
- OLT em quatro abas: Visão geral (números, ocorrências, ONUs com problema, alarmes ativos e PONs
  com as quedas por causa), ONUs, Linha do tempo e Equipamento.
- ONU: situação em frase, ação sugerida pelo motivo da queda e dois medidores com régua.
- Estado mostrado num padrão único, o "berço" com LED do painel de PONs: ocorrências (quantos clientes e a
  gravidade, no lugar da faixa colorida), cartões de PON da visão geral, OLTs e cabeçalho da ONU.
- Rótulos sem caixa alta; ocorrências sem o texto acima do título; aviso do cadastro sem a borda lateral grossa.
- Barra do navegador na cor do fundo, rolagem que não fica sob a barra fixa e lista longa de ONUs mais leve.
- Linha do tempo: data em duas linhas, o dia em cima ("Hoje", "Ontem" ou dia/mês) e a hora embaixo.
- Equipamento: ventoinhas e fontes como módulos do chassi (número com LED, RPM ou estado) e resumo no título.
- Equipamento: portas PON num painel como o frontal da OLT (LED de link, ONUs online com barra e
  leituras do SFP), sem rolagem no celular; TX, temperatura e tensão fora da faixa ficam destacados.
- Lista de OLTs e diagnóstico buscados uma vez e compartilhados pelo menu e pelas telas.

### Adicionado

- Configurações numa folha só, igual à do app técnico (perfil no menu lateral, Ajustes no celular):
  aparência (claro, escuro ou automático), modo sol (alto contraste para tela no sol), texto grande,
  admin, volta ao app técnico e versão. Usa as mesmas escolhas salvas do app técnico: dentro dele, vale nos dois.

### Corrigido

- Abas da OLT e filtros em botões com rolagem horizontal no celular: agora dividem a largura da tela,
  com nomes curtos (Visão, ONUs, Eventos, Equip.) em telas estreitas.
- Botão voltar em laço: abrindo uma tela sem passar pela anterior (busca, link, ocorrência),
  o voltar seguinte reabria a mesma tela. Agora só usa o histórico quando a página anterior é
  a tela-pai; senão troca a entrada atual pela tela-pai.

### Segurança

- Com login pelo app técnico, só entra quem o app técnico libera (`coletor_olt` no /auth/me, lista
  `COLETOR_USUARIOS` do servidor do técnico); os demais recebem "sem acesso". A integração com o
  app técnico (histórico de sinal) segue pelo token de serviço.

## [1.7.0] - 2026-11-29

### Adicionado

- Suporte à Intelbras GPON 8820i, por Telnet: ONUs com sinal na ONU e na OLT,
  distância, uptime e motivo da queda num comando por PON; alarmes ativos e
  histórico; CPU, memória, temperatura, ventoinhas e SFP das PONs.
- Suporte à Intelbras EPON 4840E, por Telnet: ONUs (serial = MAC) com
  distância e sinal na ONU de todas as PONs em dois comandos; quedas e voltas
  pela mudança de estado (volta com a hora exata do registro); CPU, memória,
  uptime, relógio e SFP das PONs. Sem sinal na OLT por ONU (a OLT não informa).
- Suporte à VSOL GPON V1600G, por Telnet: por PON, estado e serial, sinal na
  ONU e na OLT, distância, modelo e descrição; quedas com hora e motivo da
  própria OLT (Power Off = falta de energia, Onu Los = sem sinal); CPU,
  memória, temperatura, ventoinha, fontes, relógio e SFP das PONs. Requer
  `alarm all print disable` na OLT.
- Suporte à ZTE ZXA10 C610 (Titan), por Telnet: por porta, fase da ONU (já
  com o motivo: DyingGasp/LOS), serial e modelo, sinal na ONU e na OLT; alarmes
  ativos e histórico com início e fim exatos; nome, distância e últimas quedas
  da ONU aos poucos; CPU, memória, temperatura e SFP das portas.
- Cadastro mostra "Frame/slot" para a ZTE.
- Intelbras 8820i passa a ler `onu status gpon <p> details`: grava também TX,
  tensão, bias e temperatura da ONU.
- Leitura da CLI troca o avanço de cursor (`ESC[nC`) por espaços, em vez de
  apagá-lo (a VSOL alinha as colunas assim).
- Login aceita prompt com dica entre parênteses (`Username(1-32 chars):`).
- Cadastro de OLT mostra o protocolo de acesso do fabricante (SSH ou Telnet) e
  sugere a porta padrão.
- Busca de cliente ou serial em todas as OLTs, no alto da tela inicial
  (`GET /api/busca`): mostra OLT, PON, situação e sinal (na cor da faixa), e abre a ONU num toque.
- Abas da OLT ficam fixas no alto ao rolar a página.
- Histórico da OLT e eventos da ONU com a hora em hh:mm:ss.

### Alterado

- Layout novo, conforme a proposta visual aprovada:
  - cada tela tem cabeçalho próprio na barra do topo (voltar, título, subtítulo e
    ação); na OLT, o botão de atualizar da OLT fica no cabeçalho;
  - tela inicial com cabeçalho escuro (busca e números da rede), o problema mais
    grave em destaque (os demais abrem num toque) e a lista de OLTs da mais grave
    para a menos grave, com anel de % online, resumo e faixa de PONs;
  - ONUs: busca e botão Filtros com contador, PONs numa linha rolável, filtros
    ativos em chips com ×, contagem "X de Y" e folha de filtros (situação, motivo
    offline, faixa de sinal e ordenação: posição, pior sinal, nome, mais alarmes);
  - ONU em cartões: situação com régua das faixas de sinal, dica de ação, ler
    agora, identificação com copiar serial, gráfico e eventos;
  - Diagnóstico com seletor Tudo / PON e equipamento / ONUs e ícones por tipo.
  - PONs em grade (4 colunas, todas à vista, com online/total e barra), no
    lugar da linha que rolava de lado.
  - OLT: modelo, tempo ligada, temperatura e CPU num bloco único, com cor quando
    alto e barra de CPU.
  - Alarmes ativos: gravidade (Todos, Crítico, Alto, Baixo, Info) em controle
    segmentado com a quantidade; lista em cartões no lugar da tabela.
  - Histórico (da OLT e da ONU): período em controle segmentado e PON/tipo na
    folha de Filtros, com os filtros ativos em chips.
  - Textos unificados: "sinal na ONU" e "sinal na OLT" também em Atualizar e
    Configurações; CSS sem as regras do layout antigo (−13 KB).
- Visual renovado com cara de app: cartões com canto arredondado e sombra leve,
  padrões únicos (tokens) de cor, canto, sombra e animação, efeito de toque,
  campos com foco destacado, cabeçalho fixo respeitando a área segura do celular.
- No celular, as abas da OLT viram uma barra inferior com ícones (Diagnóstico,
  Alarmes, Histórico, ONUs, Equipamento); no computador ficam no alto, também fixas.
- Carregamento com esqueleto da lista no lugar de "Carregando…", erro com ícone,
  estado vazio com sinal de "tudo certo" quando a falta de itens é boa notícia e
  resultado de "Atualizar da OLT agora" em faixa colorida.
- Zoom manual desligado, como no app técnico (também a pinça no iPhone, que
  ignora o `user-scalable=no`), e texto sem seleção fora dos campos.
- Tela inicial refeita: quatro indicadores (online, offline, sem sinal, alarmes
  críticos); cartão da OLT com cabeçalho que abre a OLT, offline e alarmes
  clicáveis, etiquetas de equipamento (ligada há, temperatura, CPU), barra de
  online em cada PON e atalhos com ícone.
- Puxar para atualizar próprio: o do navegador arrastava a página e a barra de
  abas junto; agora só um indicador desce no topo e a tela recarrega.
- Topo da OLT e da ONU em etiquetas; botão de copiar ao lado do serial da ONU.
- Lista de ONUs: colunas com título ("Na ONU", "Na OLT") no lugar das setas ▼▲,
  sinal em etiquetas, motivo offline em português ("sem sinal (LOS)", "sem energia")
  com cor por motivo e seta de "abrir" em cada linha.
- Diagnóstico separado em "Portas PON e equipamento" (cartões com botão
  "Ver ONUs da PON") e "ONUs com problema" (lista compacta, a linha inteira abre a ONU).
- Tela da ONU: "Sinal na ONU" e "Sinal na OLT", datas no formato "26/11 07:20",
  estado na OLT e motivo da queda em português; online sem uptime mostra desde quando.
- "Coletar agora" virou "Atualizar da OLT agora" e o andamento aparece em português
  ("lendo o sinal na OLT" no lugar de "rx_olt").

- Histórico guardado por 30 dias (era 90). Sinais com mais de 7 dias viram uma
  média por hora (novo parâmetro "Sinal completo por", em Configurações); a
  compactação roda junto com a limpeza, a cada 6 h. Botões de período maiores
  que o histórico guardado não aparecem mais.

### Corrigido

- Queda por falta de energia aparecia como "sem sinal (LOS)" nos alarmes. A
  C-DATA gera DGi e, 1 s depois, LOSi e LOFi da mesma ONU; numa queda em massa
  os alarmes das várias ONUs vêm intercalados e o agrupamento, que só juntava
  vizinhos, separava o trio (ex.: OLT-BDI PON 1, 29/11: 8 ONUs como LOS). Agora
  agrupa por ONU. A contagem de alarmes por gravidade da tela inicial também
  conta o trio como um alarme só, e LOFi sem LOSi aparece como perda de quadro.
- ONU removida da OLT continuava no coletor por até 90 dias: contava como
  offline nos totais e, na Datacom, era consultada a cada ciclo de RX OLT
  (216 falhas por dia "syntax error: incomplete path" na OLT-VSJ). Agora,
  quando a lista da porta não traz mais a ONU, ela sai do banco junto com a
  série de sinais. Só apaga com lista confirmada (C-DATA: bate com o total do
  rodapé ou a OLT diz que a porta está vazia; Datacom: porta com ONUs listadas).
- Lista de ONUs e Diagnóstico levavam ~4 s numa OLT de 600 ONUs: a última
  leitura de cada ONU passou a ser buscada pelo índice e a média de 7 dias
  fica em cache por 10 minutos.

## [1.6.8] - 2026-10-22

### Corrigido

- Coleta parada em todas as OLTs depois de um erro de banco (ex.: disco cheio
  no servidor em 18/10). O erro acontecia fora da rotina de coleta, ao ler os
  parâmetros, e encerrava a thread da OLT sem aviso; "Coletar agora" entrava
  na fila e nunca era atendido até reiniciar o serviço. Agora o erro vai para
  o log e a coleta tenta de novo a cada 10 s, voltando sozinha quando o banco
  se recupera.

### Alterado

- Notas das releases no GitHub montadas pelo `tools/notas_release.py` a partir
  deste CHANGELOG: título "v1.6.7 · assunto", seções com ícones, cada item numa
  linha só (sem quebras no meio da frase), comando de atualização copiável e
  link para comparar com a versão anterior. Aplicado a todas as releases.

## [1.6.7] - 2026-10-05

### Corrigido

- Porta PON da C-DATA aparecia "Sem link" com as ONUs online (ex.: 85 de 89).
  O link é inferido, e o RX do SFP da PON em -40 dBm contava como "sem luz";
  em GPON as ONUs transmitem em rajadas e essa leitura do SFP dá -40 com a
  porta funcionando. Agora a porta só fica sem link quando nenhuma ONU dela
  está online; fibra cortada continua aparecendo pelo alarme de LOS da PON.

## [1.6.6] - 2026-10-03

### Alterado

- **Coleta de RX OLT desligada nas OLTs C-DATA.** O `show port ddm-info
  <porta> with-onu-optical` (firmware V1.x) sobrecarregava a CPU da OLT. Na
  V3.x o RX OLT continua chegando junto da coleta de ONUs (`optical-info ...
  all`), e o SFP da PON segue lido no ciclo de equipamento. Nas C-DATA V1 o
  RX OLT deixa de ser atualizado (fica "—"); o RX ONU não muda. Na Datacom
  nada muda.
- "Coletar agora" não oferece RX OLT nas C-DATA, e o intervalo de RX OLT em
  Configurações passa a dizer que vale só para a Datacom.

## [1.6.5] - 2026-10-02

### Alterado

- No celular, a barra mostra "OLTs" ao lado do ícone (antes só o ícone); o
  "HOTNET" continua só em telas maiores.

## [1.6.4] - 2026-10-02

### Alterado

- Botão **App técnico** (voltar para o app técnico, no coletor publicado em
  `/olt/`) passa para a esquerda da barra, no mesmo formato do voltar das
  páginas: seta, contorno e área de toque maior. No celular, o nome "OLTs
  HOTNET" some para caber (fica o ícone).

## [1.6.3] - 2026-10-02

### Corrigido

- Instalador aceitava qualquer número como porta local do coletor (ex.: "1"
  digitado por engano) e o serviço não subia (porta abaixo de 1024 precisa de
  root). Agora só aceita de 1024 a 65535, e uma porta inválida salva numa
  instalação anterior não volta como padrão (usa 8090).
- Instalador não percebia que tinha sido atualizado quando rodado do próprio
  repositório (`/opt/coletor-olt/deploy/install.sh`, o uso normal): comparava
  o arquivo com ele mesmo depois do `git pull`. Agora compara o conteúdo de
  antes e depois do pull e, se mudou, continua pela versão nova.

## [1.6.2] - 2026-10-02

### Alterado

- Botão **voltar** do topo das páginas com cara de botão (seta e contorno,
  área de toque maior) e dizendo para onde volta ("ONUs da PON 3", "OLTs").
- Voltar retorna à tela anterior do jeito que estava: mesma PON, filtros,
  busca e rolagem da lista de ONUs. Aberta por link direto, vai para a lista.
- Depois de salvar ou excluir uma OLT, voltar não reabre o formulário.

## [1.6.1] - 2026-10-02

### Alterado

- Lista de ONUs sem as barras de sinal: cada linha mostra só o RX ONU (▼) e o
  RX OLT (▲) com a cor da faixa. O gráfico do sinal no tempo fica na tela da
  ONU, aberta ao tocar na linha, com todos os detalhes.
- Tela da ONU sem a barra de sinal: as leituras atuais e, logo abaixo, o
  gráfico.

## [1.6.0] - 2026-10-02

### Adicionado

- **Acesso de admin.** Botão **Admin** no alto da tela, com usuário e senha
  próprios do coletor. Só o admin cadastra, edita e exclui OLTs, vê o
  cadastro (credenciais), testa acesso e muda as Configurações (intervalos,
  faixas, IPs liberados). Os técnicos continuam vendo tudo e forçando coletas.
  O servidor confere em toda ação (403 sem o login de admin).
- Senha do admin guardada só como hash scrypt; sessão de 8 h em cookie
  HttpOnly/SameSite=Strict; 5 tentativas erradas bloqueiam o IP por 15
  minutos; trocar usuário/senha encerra as outras sessões de admin.
- Troca de usuário/senha em Configurações → Acesso de admin, ou pelo servidor
  com `python -m coletor.admin`. O instalador pergunta o admin na primeira vez.

## [1.5.1] - 2026-10-02

### Corrigido

- Instalador: na atualização, baixa a versão nova antes das perguntas e, se o
  próprio instalador mudou, continua pela versão nova. Antes, novidades do
  instalador (como gerar o token de integração) só valiam rodando duas vezes.

## [1.5.0] - 2026-10-02

### Adicionado

- **Integração com o app técnico** (`/api/integracao/onu`): pelo serial da
  ONU — igual no Controllr e na OLT — devolve o que o Controllr não guarda:
  histórico de RX/TX da ONU e RX na OLT, quedas com motivo, hora, volta e
  duração, alarmes ativos e a situação da PON (quantas caíram juntas nos
  últimos 15 minutos). Também aceita OLT + porta + posição e tem
  `POST /api/integracao/onu/atualizar` para ler a ONU na hora.
- Token de serviço `COLETOR_SERVICO_TOKEN` (cabeçalho `X-Servico-Token`) só
  para essas rotas; o instalador gera um no modo técnico, se ainda não houver.
- O coletor registra quando o serial atual apareceu em cada posição
  (`sn_desde`): após troca de ONU, o histórico entregue começa na troca.

## [1.4.1] - 2026-10-02

### Corrigido

- Coleta de ONUs da C-DATA falhava inteira quando uma porta PON não tinha
  ONU cadastrada: a OLT responde `Error: There is no ONT avaliable` em vez de
  uma tabela vazia. A porta agora é registrada com 0 ONUs e o ciclo segue
  para as demais.

## [1.4.0] - 2026-10-02

### Adicionado

- **Suporte ao firmware C-DATA V3.x** (testado na V3.3.76), mantendo a V1.x.
  A sessão reconhece o prompt `(config-gpon-F/S)#` e o paginador
  `--More ( Press 'Q' to quit )--`, e os parsers leem os formatos novos de
  alarmes (AlarmId/Level, `ONU: n`, `ONU-SN(...)` e o `(clear)` na linha de
  baixo, que vira evento de normalização), lista de ONUs, detalhe da ONU, SFP
  da PON, CPU, temperatura, fontes e uptime.
- Na V3 a descrição (nome do cliente) já vem na lista de ONUs e o RX na OLT
  vem no `show ont optical-info <porta> all`: os dois são gravados a cada
  ciclo de ONUs, e o ciclo lento de RX na OLT passa a ler só o SFP da PON
  (sem o demorado `with-onu-optical`).
- Novos alarmes no catálogo: temperatura, tensão e corrente do laser da ONU,
  TX do SFP da PON fora do limite e SFP não reconhecido.
- `tools/diagnostico_cdata.py`: roda todos os comandos de leitura numa OLT
  cadastrada e confere cada parser, sem gravar no banco.

### Corrigido

- A sessão manda `terminal length 0` ao entrar no modo privilegiado. Algumas
  OLTs não guardam essa opção na configuração, e a paginação ficava ativa em
  toda sessão nova. A quebra pelo `--More--` continua como reserva.
- Fontes: slot sem fonte aparece como "slot vazio", e não mais como alerta.

## [1.3.1] - 2026-10-02

### Corrigido

- Cadastro de OLT (C-DATA): o campo Frame/slot esticava para acompanhar a
  altura de "Portas PON em uso" e ficava desalinhado. Os campos agora ocupam
  só a altura do próprio conteúdo, e o Frame/slot ganhou uma dica curta.

## [1.3.0] - 2026-10-02

### Adicionado

- **Publicação dentro do app técnico**, em `https://<domínio do técnico>/olt/`,
  sem domínio nem certificado novos. O instalador pergunta o modo (dentro do
  técnico ou domínio próprio) e, no primeiro, só grava um trecho em
  `/etc/coletor-olt/web/` que o vhost do técnico (PWA técnico 1.6.0+) inclui
  se existir — o técnico continua funcionando igual sem o coletor.
- **Login pelo app técnico** (`COLETOR_AUTH=tecnico`): o coletor aceita a
  sessão do PWA técnico (cookie `TECSESSION`), validada no `/auth/me` do
  backend dele e guardada por 1 minuto. Sem sessão, a interface manda para o
  login do técnico e volta para o coletor depois de entrar.
- `GET /api/saude` aberto, usado pelo PWA técnico para mostrar o menu
  **OLTs** só quando o coletor está instalado.
- Interface funciona com caminho base configurável no build
  (`COLETOR_BASE=/olt/`); na barra de cima aparecem o técnico logado e o
  link "‹ App técnico".

### Alterado

- `deploy/DEPLOY.md` reescrito com os dois modos e um checklist para cada.

## [1.2.2] - 2026-10-02

### Corrigido

- Configurações: o valor padrão de cada campo ("padrão 5 min") ficava solto
  numa linha abaixo do campo, sem unidade e desalinhado. Agora fica na mesma
  linha, em coluna própria, com a unidade, e muda de cor quando o valor
  digitado é diferente do padrão. A barra fixa de "Salvar configurações"
  ganhou uma borda para não se confundir com o conteúdo.

## [1.2.1] - 2026-10-02

### Corrigido

- O instalador atualiza o próprio arquivo com `git pull` durante a execução;
  como o bash lê o script aos poucos, a versão nova podia ser executada pela
  metade. Agora o script inteiro é lido antes de começar.

## [1.2.0] - 2026-10-02

### Adicionado

- **IPs liberados em Configurações**: ACL de IPv4/IPv6 (IP ou rede, com
  comentário opcional) aplicada pelo coletor em toda a `/api`, valendo na
  hora, sem reinstalar. Mostra o IP de quem está acessando, tem botão para
  incluí-lo e recusa salvar uma lista que trancaria o próprio usuário.
  Chamadas locais no servidor (integração com o app técnico) não passam pela
  ACL. "Restaurar padrões" não mexe nessa lista.

### Corrigido

- O instalador sobrescrevia o PWA técnico quando recebia o mesmo domínio
  dele (vhost `sites-available/<domínio>.conf` e build em
  `/var/www/<domínio>`, os mesmos caminhos do app técnico). Agora o coletor
  usa pasta e vhost com nome próprio (`/var/www/coletor-olt`,
  `coletor-olt-<domínio>.conf`, com a marca `@coletor-olt@`) e o instalador
  **recusa, antes de alterar qualquer coisa**, um domínio que já pertence a
  outro site do servidor. Ao trocar de domínio, só desativa vhosts antigos
  do próprio coletor.
- `COLETOR_CORS` no `.env` acompanha o domínio quando ele muda.

## [1.1.0] - 2026-10-02

### Adicionado

- Instalador para o servidor (`deploy/install.sh`), no mesmo modelo do PWA
  técnico e em paralelo com ele: usuário de sistema e serviço systemd
  próprios ouvindo só em `127.0.0.1`, mesmo Apache/Nginx já em uso (só
  adiciona o vhost), certificado Let's Encrypt com renovação automática,
  configuração em `/etc/coletor-olt` e dados em `/var/lib/coletor-olt`.
  Rodar de novo atualiza sem perder dados.
- Site protegido por usuário/senha do servidor web (HTTP Basic), inclusive
  `/api`, com lista opcional de IPs liberados — a interface não tem login
  próprio.
- Vhosts de exemplo para Nginx e Apache e guia de deploy
  (`deploy/DEPLOY.md`) com checklist.

### Removido

- `deploy/coletor-olt.service` (o instalador gera o serviço).

## [1.0.0] - 2026-10-02

Primeira versão: coleta por SSH de OLTs C-DATA e Datacom, histórico em
SQLite e interface web para o técnico.

### Adicionado

- Coleta por SSH da **C-DATA FD16xx** (FD1616GS/FD1608SN): alarmes ativos e
  histórico, equipamento (CPU, memória, temperatura, ventoinhas, fontes,
  firmware, SFP das PONs), ONUs por porta com RX/TX na ONU e RX na OLT
  (`ddm-info ... with-onu-optical`).
- Coleta por SSH da **Datacom DmOS** (DM4610, DmOS 12.6): ONUs por porta,
  detalhe e RSSI por ONU em rodízio, alarmes ativos, equipamento (CPU,
  memória, sensores, ventoinhas, fonte, SFP e estado das portas PON).
- Histórico de quedas da Datacom a partir do `Last down reason/time` das ONUs
  (o DmOS não tem histórico de alarmes); demais alarmes pela diferença entre
  leituras de `show alarm`.
- Uma sessão SSH e uma fila com prioridade por OLT (a CLI atende um comando
  por vez): manual → alarmes → equipamento → ONUs → RX OLT em pedaços.
- Coleta manual ("Coletar agora") por tipo e por porta, e leitura de uma ONU
  na hora.
- Intervalos de coleta, faixas de sinal e retenção (90 dias) configuráveis
  pela tela, valendo sem reiniciar; botão **Restaurar padrões**.
- Cadastro de OLTs pela interface, com teste de acesso antes de salvar e
  senha criptografada no banco (`dados/chave.key`); importação opcional de
  `olts.toml`.
- Diagnóstico por ONU e por porta PON: faixas de RX ONU/RX OLT, perda em cada
  sentido (aponta laser da ONU ou curvatura), degradação contra a média de 7
  dias, ONU oscilando, queda em massa (energia × LOS), sinal ruim
  generalizado na PON, PON sem link, SFP não suportado, serial duplicado,
  relógio da OLT errado.
- Estado da porta PON na C-DATA inferido por RX do SFP sem luz ou nenhuma
  ONU online.
- Correção das datas de alarmes da C-DATA registrados com a OLT sem relógio
  (ano 2000), estimadas a partir do boot.
- Tela inicial com resumo da rede, "Precisa de atenção agora", cartão por OLT
  com saúde, fileira de PONs e ONUs offline por motivo (com link para a lista
  filtrada).
- Telas da OLT (diagnóstico, alarmes ativos, histórico, ONUs, equipamento) e
  da ONU (régua RX ONU/RX OLT, gráfico de sinal, cadastro, eventos).
- Tema claro e escuro; layout para celular.
- Testes dos parsers e das coletas contra saídas reais anonimizadas
  (`tests/fixtures`), simulador e OLT de desenvolvimento (`tools/`).

[não lançado]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.10.0...HEAD
[1.12.0]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.11.0...v1.12.0
[1.11.0]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.10.0...v1.11.0
[1.10.0]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.9.3...v1.10.0
[1.9.3]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.9.2...v1.9.3
[1.9.2]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.9.1...v1.9.2
[1.9.1]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.9.0...v1.9.1
[1.9.0]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.8.0...v1.9.0
[1.8.0]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.7.0...v1.8.0
[1.7.0]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.6.8...v1.7.0
[1.6.8]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.6.7...v1.6.8
[1.6.7]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.6.6...v1.6.7
[1.6.6]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.6.5...v1.6.6
[1.6.5]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.6.4...v1.6.5
[1.6.4]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.6.3...v1.6.4
[1.6.3]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.6.2...v1.6.3
[1.6.2]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.6.1...v1.6.2
[1.6.1]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.6.0...v1.6.1
[1.6.0]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.5.1...v1.6.0
[1.5.1]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.5.0...v1.5.1
[1.5.0]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.4.1...v1.5.0
[1.4.1]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.4.0...v1.4.1
[1.4.0]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.3.1...v1.4.0
[1.3.1]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.2.2...v1.3.0
[1.2.2]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.2.1...v1.2.2
[1.2.1]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/jmanoelslva/COLETA-OLT/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/jmanoelslva/COLETA-OLT/releases/tag/v1.0.0
