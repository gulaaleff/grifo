# Grifo

Printou, grifou, colou. Um app leve para estudar: recebe um print, deixa grifar e anotar na hora, e copia a imagem pronta para colar no caderno (OneNote, Notion, Keep, Word…).

**Abrir:** https://gulaaleff.github.io/grifo/

## Instalar

- **Android (tablet ou celular):** baixe o **[grifo.apk](https://github.com/gulaaleff/grifo/releases/download/android/grifo.apk)**, abra o arquivo e permita instalar de fonte desconhecida. Dentro do app, toque em *Ativar atalho de print*.
- **Windows:** abra https://gulaaleff.github.io/grifo/ no Edge ou Chrome → ícone de instalar na barra de endereço.

### Atalho de print no Android

O app Android usa o serviço de acessibilidade do Android 11+ só para tirar o print e mostrar o botão flutuante. Ele não lê o conteúdo da tela e não envia nada para a internet.

- **Botão flutuante:** fica na borda da tela. Toque para capturar, arraste para mudar de lugar.
- **Bloco nas Configurações rápidas:** Central de controle → lápis (Editar) → arraste *Grifo*.
- **Print do sistema:** três dedos para baixo → Compartilhar → *Grifar no Grifo*.

Se a chave da acessibilidade estiver cinza ("Configuração restrita"): Ajustes → Apps → Grifo → menu ⋮ → *Permitir configurações restritas*. No Xiaomi, ligue também *Início automático* e deixe a bateria *Sem restrições*.

## Como usar

| Android | Windows |
| --- | --- |
| Tire o print → **Compartilhar → Grifo** | **Ctrl+Shift+G** captura a tela (a tecla pode ser trocada) |
| Toque longo no ícone: *Colar e grifar*, *Da galeria*, *Última captura* | **Win+Shift+S** e volte ao Grifo: o recorte já abre |
| Botões *Colar e grifar* e *Da galeria* na tela inicial | Ctrl+V cola qualquer imagem, ou arraste o arquivo |

No editor: recortar, grifar (marca-texto), caneta, seta, caixa, texto, passos numerados, ocultar área (pixelizar) e apagar. **Copiar** coloca a imagem final na área de transferência; **Salvar** baixa um PNG.

### Tecla global no Windows

Um app web não registra teclas globais sozinho. Para abrir o Grifo de qualquer lugar:

1. Instale o Grifo.
2. Menu Iniciar → botão direito em **Grifo** → *Abrir local do arquivo*.
3. Botão direito no atalho → *Propriedades* → *Tecla de atalho* (ex.: Ctrl+Alt+G).
4. Em **Atalhos** no app, ligue *Ao abrir, ir direto para a captura*.

## Privacidade

Tudo fica no aparelho (IndexedDB). Nenhuma imagem é enviada para servidor. As capturas recentes são apagadas depois de 30 dias.

## Técnica

PWA sem dependências nem build: `index.html`, `styles.css`, `app.js`, `sw.js` e `manifest.webmanifest`.

O app Android (`android/`) é um projeto Java sem bibliotecas extras: um WebView com estes mesmos arquivos, o serviço de acessibilidade (print e botão flutuante), o bloco das Configurações rápidas e uma ponte para copiar, salvar e compartilhar. O GitHub Actions compila e publica o APK a cada push na `main` (`.github/workflows/android.yml`), assinado com os segredos `KEYSTORE_B64` e `KEYSTORE_PASS`.

- Compartilhar do Android: Web Share Target (`share_target` no manifest, tratado no `sw.js`).
- Atalhos do ícone: `shortcuts` no manifest.
- Captura no Windows: `getDisplayMedia`. No Android o navegador não oferece captura de tela, por isso o caminho é o Compartilhar.
- Offline: service worker com cache da aplicação.

Para publicar uma versão nova, suba os arquivos e troque `VERSAO` em `sw.js` e em `app.js` (e `versionName` em `android/app/build.gradle`).
