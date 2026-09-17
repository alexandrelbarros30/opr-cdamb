# Automação do SisMatBel oficial pelo Chrome

## Objetivo
Permitir que o operador preencha RG, arma, munição e colete na plataforma e execute os três cadastros no SisMatBel oficial já aberto e autenticado.

## O que será construído
- Uma extensão Chrome Manifest V3 para instalar no computador conectado à rede da PMERJ.
- Comunicação local entre a plataforma e a extensão, sem guardar login ou senha.
- Execução sequencial dos cadastros de arma, munição e colete na ficha do RG informado.
- Confirmação automática de “Sim” em cada cadastro, com apenas um clique por operação.
- Verificação da ficha antes da munição: se o RG já tiver 50 unidades ativas, a etapa será ignorada; nenhum novo lançamento poderá ultrapassar 50.
- Resultado por etapa: concluído, ignorado ou erro, permitindo saber exatamente o que foi gravado.
- Área de instalação e diagnóstico na página de integração, com download da extensão e instruções.

## Segurança e limites
- A extensão funcionará somente no domínio oficial `sismatbel.pmerj.rj.gov.br` e no endereço desta plataforma.
- O operador continuará fazendo login diretamente no SisMatBel oficial; credenciais não serão lidas nem armazenadas.
- O SisMatBel precisa estar acessível pela rede/VPN da PMERJ e aberto em uma aba do Chrome.
- A extensão será entregue em ZIP para instalação manual no modo de desenvolvedor do Chrome.

## Detalhes técnicos
- O formulário enviará uma mensagem identificada para a extensão; a extensão abrirá a ficha `rg_cautelas.php?rg=...` e executará um script de conteúdo.
- O script usará os modais reais `ModalArma`, `ModalMunicao` e `ModalColete`, aguardará listas Select2 e validará os dados visíveis após cada gravação.
- Serão usados bloqueios de execução e identificadores por operação para impedir duplo clique e repetição acidental.
- O cadastro na nossa base não será realizado por esse comando; o destino será exclusivamente o SisMatBel oficial.

## Validação
- Verificar o pacote da extensão e seus arquivos.
- Testar a comunicação plataforma–extensão sem credenciais.
- Conferir a interface em desktop e confirmar que os erros de conexão e de cadastro aparecem claramente.
