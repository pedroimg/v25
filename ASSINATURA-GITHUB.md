# Assinar a Molly TV no GitHub Actions

Crie uma chave uma única vez no seu computador. Guarde o arquivo e a senha em local privado.

1. No Android Studio, abra Build → Generate Signed Bundle / APK → APK → Next → Create new. Escolha o arquivo mollytv-release.jks, alias mollytv e validade de pelo menos 25 anos. Anote a senha do arquivo e a do alias.
2. No Windows, na pasta da chave, abra o PowerShell e copie a chave em Base64 para a área de transferência com o comando abaixo.

   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes((Resolve-Path '.\mollytv-release.jks'))) | Set-Clipboard
   ```

3. No repositório, abra Settings → Secrets and variables → Actions → New repository secret. Crie os quatro segredos. Em MOLLY_KEYSTORE_BASE64 cole o conteúdo da área de transferência. Em MOLLY_STORE_PASSWORD informe a senha do arquivo. Em MOLLY_KEY_ALIAS informe mollytv. Em MOLLY_KEY_PASSWORD informe a senha do alias. Limpe a área de transferência depois.
4. Extraia o projeto na raiz do repositório, inclusive a pasta .github. Execute Actions → Build Android APK → Run workflow. Baixe MollyTV-v22-APK e extraia MollyTV-V22.apk.
5. Como sua V16 de teste pode ter outra assinatura, pode ser necessário desinstalá-la uma vez. Isso apaga os dados locais. Nas próximas versões, conserve a chave, os secrets e o applicationId br.com.playerxtream e aumente o versionCode. A V19 usa 26.

O workflow exige a assinatura de release e interrompe a compilação se faltar um segredo. Mantenha uma cópia de segurança da chave fora do GitHub. Nunca envie a chave, o Base64 ou as senhas pelo chat.
