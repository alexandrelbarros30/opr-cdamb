# Consulta de materiais por RG: mostrar todos os RGs, na ordem

## Problema
Hoje o quadro só monta linhas a partir das fichas que foram lidas no SisMatBel. Por isso, um RG que não foi lido ou que não tem nada acautelado não aparece. E, com o filtro de data ligado, os RGs sem arma e sem colete também são retirados.

## O que muda
- O quadro passa a ter uma linha para **cada RG consultado**, na mesma ordem da lista ou planilha, com numeração 1, 2, 3...
- Uma nova coluna, **Situação da cautela**, recebe um destes valores:
  - **Completa**: tem arma, munição e colete.
  - **Parcial — falta: arma / munição / colete**: lista o que ainda precisa ser corrigido.
  - **Sem cautela**: a ficha foi lida, mas não há nenhum material.
  - **Não consultado / falha na leitura**: o RG estava na lista, mas a ficha não foi lida.
- Um novo filtro, **Situação** (Todos / Completa / Parcial / Sem cautela / Falha), deixa ver só quem precisa de correção.
- Contadores no topo do quadro: completas, parciais, sem cautela e falhas.
- Os filtros de data e GH deixam de esconder as linhas incompletas: elas sempre aparecem quando "Situação" não está em "Completa".
- O arquivo CSV exportado e a tela **Monitoramento ao vivo** usam a mesma lista completa, com a coluna Situação.
- No histórico, cada RG passa a ser gravado como Completo, Com pendências ou Erro, e não mais só "ficha consultada".

## Detalhes técnicos
- Guardar `rgsConsultados: string[]`, na ordem dos alvos, ao iniciar `consultarMateriais`. Na retomada, preservar a lista e acrescentar os novos RGs no fim. Salvar junto ao estado local e restaurar com ele.
- Guardar as falhas de leitura em `falhasConsulta: Record<rg, motivo>`.
- Montar `linhasConsulta` a partir de `rgsConsultados`, buscando a ficha por RG normalizado e calculando `situacao` e `faltando`. Fichas antigas, sem lista salva, entram no fim da lista.
- Ajustar a ordem dos filtros e a tabela, que ganha a coluna e o destaque das linhas com pendência. Ajustar também `baixarConsulta` e o payload do monitor.
- Teste unitário para a função pura de classificação: completa, parcial com cada item faltando, sem cautela e falha.
