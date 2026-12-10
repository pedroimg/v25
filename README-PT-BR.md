# Molly TV V25 para Android
Pacote br.com.playerxtream, versionCode 36, Android 6 ou superior. O projeto abre http://player.nossaloja.sbs/molly3.0/android.php. O portal da hospedagem V20 deve estar disponível nesse endereço. Esta atualização não altera os arquivos da hospedagem.

## Compilar

Extraia o ZIP e envie o conteúdo para a raiz do repositório, incluindo .github/workflows/android.yml. Um commit na main ou master inicia Build Android APK. Sem os quatro segredos, a execução gera MollyTV-V25-teste.apk com assinatura automática de teste. Em Actions, abra a execução concluída e baixe MollyTV-v25-APK em Artifacts. Para gerar a versão de distribuição com sua chave, siga ASSINATURA-GITHUB.md.

A V15 conserva o MAC já salvo no APK. Na primeira abertura conectada, registra um vínculo de recuperação na hospedagem. Uma instalação nova calcula uma identidade a partir do identificador Android do perfil. Para recuperar após reinstalar, são necessários o mesmo aparelho, perfil, assinatura e os dados de recuperação no servidor. Aparelhos sem identificador Android utilizável usam um identificador local. Se já removeu a versão anterior antes de registrar o vínculo, use a transferência de MAC existente no painel.

## Uso
O último servidor pago é validado antes de abrir o menu. A última lista grátis volta à seleção. A carga inicial prepara canais, filmes, séries e o guia curto de um canal. O restante do guia carrega ao escolher o canal. Capas são carregadas ao entrar na pasta. As categorias e listas no Android têm cache privado de 15 minutos.

No controle, use seta direita para focar a prévia e OK para abrir a tela cheia. Segure OK sobre um canal para abrir a confirmação de favorito. No celular, toque e segure. A Multitela depende da regra do painel e da capacidade do aparelho de decodificar dois vídeos simultâneos.

Abra Timer de cozinha nos controles de reprodução. Ao zerar, o app mostra a mensagem e toca por dez segundos. Sem OK, repete uma vez um minuto após o primeiro aviso. A contagem acompanha a navegação dentro da Molly TV. Na rádio, Voltar sai da animação sem interromper a estação.

### DNS do player
Em Configurações, escolha Automático, Cloudflare, Google ou Quad9. A escolha vale para as conexões nativas da API Xtream e de mídia. A hospedagem do portal e as imagens do WebView usam o DNS do Android. Atualizar conserva a escolha da sessão. Na hospedagem, Extras define o comportamento da próxima abertura.

## Atualização — conteúdo adulto com cadeado
- Arquivo alterado: app/src/main/assets/android-app-v15.js (o APK usa esta cópia local do portal).
- Requer o api.php novo na hospedagem (ação adult_check), que confere a senha no servidor.
- Pastas adultas aparecem com 🔒; pedem a senha ao abrir; nada adulto entra em Retomar/Últimos assistidos.

## V21 — desempenho
Em Configurações > Desempenho do aplicativo: Automático (padrão), Modo leve e Modo completo. Automático usa modo leve em dispositivos low-RAM ou com até aproximadamente 2,15 GiB de RAM total. A preferência é local e persistente. O modo leve reduz efeitos e frequência de sincronização; não limita a resolução do vídeo principal. A reprodução normal usa SurfaceView; sobreposições de vídeo mantêm TextureView. O diagnóstico mostra a amostra de FPS renderizados (após 2 s de reprodução), quadros perdidos acumulados, decoder (hardware/software quando identificável em Android 10+) e RAM. A compilação e os testes físicos ainda são necessários.

## V22 — ajustes autorizados (somente Android)
- Tela cheia: reduz verificações visuais sem função quando a interface está oculta. Mantém estado/reconexão do player, comunicação de status e conta, progresso, temporizador, anúncios e controles.
- Rodapé: explicita a cor de preenchimento configurada e aplica o contorno por sombra, para compatibilidade com WebViews antigas.
- Controle: contorno branco de alto contraste no login; navegação lateral não entra no menu superior; listas verticais percorrem os itens antes de entrar no menu superior.
- Campos de digitação: foco sem IME, OK para abrir; toque continua abrindo o teclado.
- Hospedagem V20, URL, assinatura e os três modos de desempenho permanecem.
- Validação local de sintaxe e testes de lógica; compilação assinada e testes físicos ainda necessários.

## V23 — ajustes autorizados
- Rádio: uma estação por vez; monitoramento local a cada 3 segundos, inclusive no serviço de áudio; botões anterior/próxima e lista sobre GIF.
- TV ao vivo: monitoramento local a cada 3 segundos; reconexão após erro ou congelamento persistente (quatro amostras sem avanço). Mantém a alternativa MPEGTS do modo automático.
- Sincronização administrativa no login e na Home, sem vídeo/rádio ativo; verificação imediata ao retornar e nominalmente a cada 20 segundos; falhas silenciosas com espera progressiva. A atualização PHP V23 é necessária para a revisão.
- Status do MAC: títulos de filmes e séries e envio periódico a cada 120 segundos.
- Portal configurado em /molly3.0, assinatura e modos de desempenho mantidos.
- Código-fonte para compilar; teste no Android real necessário.

## V23.1 — correção do indicador de login
- Internet OK · Hospedagem OK aparece quando a revisão da hospedagem responde corretamente; não acrescenta consultas ao PHP nem reativa teste automático de velocidade. Se falhar, não mostra erro de sincronização.
- Mantém o workflow e a configuração de assinatura da V23 original. Use a mesma chave que assinou o APK anterior para instalar por cima; a assinatura de teste automática não garante o mesmo certificado.
- Compile pelo GitHub e valide em aparelho antes de distribuir.


## V24 — ajustes Android
- Foco branco com contorno escuro em botões primários e selecionados; a cor de seleção permanece. A busca recebe borda externa, sem cobrir o texto. Nenhuma regra de acesso ou PIN é alterada.
- Retorno da tela cheia ao catálogo ao vivo mantém a estrutura e o espaço da prévia; a geometria nativa é aplicada após o estado visual da WebView, com fallback de 180 ms. Não duplica listas nem recria o player.
- Sincronização administrativa apenas no login e Home (sem mídia ativa), imediata ao entrar e a cada 20 s quando online. Cancela requisições administrativas em andamento ao sair dessas telas; preserva cache, retentativas offline e status a cada 2 minutos.
- Mantém pacote, geração do MAC, regras de assinatura e hospedagem. O nome dos artefatos passa a V24.
- Validação estática; compilação GitHub e testes em aparelhos ainda necessários.

## V25 — Android
- OK longo na lista de canais alterna favorito sem confirmação nem mudança de transmissão. OK curto mantém a ação existente.
- EPG acompanha o foco após 500 ms, com cache limitado e isolamento por lista/conta. A V24 só pré-carregava o EPG de um canal; os demais são obtidos quando necessários e os resultados reutilizados.
- Retoma o último canal permitido ao entrar em TV ao vivo, com categoria e janela da lista. As proteções existentes permanecem.
- Navegação explícita pelos controles da rádio.
- Cache dos servidores gratuitos no cofre Android existente; requer uma sincronização bem-sucedida antes de usar a hospedagem offline. A autenticação no servidor de transmissão continua obrigatória.
- Teste de ping/download ao entrar no login; usa os arquivos de medição já existentes na hospedagem, não roda durante a reprodução.
- Previsão por hora de hoje e amanhã, próximos sete dias e dados adicionais em cache de uma hora. O serviço Open-Meteo mantém suas condições de licenciamento; confirme o plano para uso comercial.
- A etapa `Incorporar municípios do IBGE` no GitHub baixa e valida a base oficial durante a compilação. A pesquisa de nomes é local no APK; ao selecionar uma cidade pela primeira vez, a geocodificação usa o serviço meteorológico. Se o IBGE estiver inacessível durante a compilação, a etapa tenta novamente e falha de forma explícita caso não obtenha a base completa.
- Textos de validade da lista e novos textos do clima respeitam o idioma selecionado.

Não substitua a hospedagem. A assinatura, o pacote e o identificador do dispositivo permanecem como na V24. Teste o APK gerado antes de distribuir.
