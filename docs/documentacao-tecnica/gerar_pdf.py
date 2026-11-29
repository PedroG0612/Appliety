"""Gera docs/Documentacao_Tecnica_Appliety_v1.0.0.pdf a partir de documentacao.html.

Preenche os campos {{...}} com os resultados reais (docs/evidencias/testes-backend.txt), o commit
atual e as capturas de tela, e imprime o HTML em PDF com o Chrome/Edge em modo headless.

Uso (na raiz do projeto):  python docs/documentacao-tecnica/gerar_pdf.py
"""
from __future__ import annotations

import datetime as dt
import html
import re
import shutil
import subprocess
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
EVID = ROOT / "docs" / "evidencias"
OUT = ROOT / "docs" / "Documentacao_Tecnica_Appliety_v1.0.0.pdf"

MODULES = {
    "accounts": "Contas e autenticação", "companies": "Empresas e verificação", "core": "Núcleo, Storage e imagens",
    "jobs": "Vagas e candidaturas", "matching": "Matching", "messaging": "Mensagens", "moderation": "Administração e relatórios",
    "notifications": "Notificações", "profiles": "Perfis", "social": "Rede social",
}

CAPTIONS = {
    "01-pagina-inicial.png": "Página inicial pública (layout do Figma).",
    "02-login.png": "Tela de login.",
    "03-feed-candidato.png": "Feed do candidato com publicações, resumo do perfil e vagas recomendadas com nota de compatibilidade.",
    "04-buscar-vagas.png": "Buscar vagas: filtros (incluindo faixa salarial), recomendações e grade de vagas.",
    "05-detalhe-vaga.png": "Detalhe da vaga com a explicação do matching por dimensão.",
    "06-minhas-candidaturas.png": "Minhas candidaturas: contadores, etapas do processo e próximo passo.",
    "07-mensagens.png": "Mensagens: conversas, conversa aberta e painel do contato.",
    "08-minha-rede.png": "Minha rede: convites recebidos e sugestões de conexão por habilidades em comum.",
    "09-notificacoes.png": "Notificações por categoria e preferências do que receber.",
    "10-perfil-candidato.png": "Perfil do candidato com indicador de completude.",
    "11-painel-recrutador.png": "Painel de recrutamento da empresa.",
    "12-painel-admin.png": "Painel administrativo com indicadores e relatórios PDF/Excel.",
    "13-feed-modo-escuro.png": "Feed no tema escuro.",
    "14-buscar-vagas-modo-escuro.png": "Buscar vagas no tema escuro.",
    "15-celular-buscar-vagas.png": "Layout responsivo no celular (390 px).",
}


def backend_results() -> tuple[str, str]:
    text = (EVID / "testes-backend.txt").read_text(encoding="utf-8", errors="replace")
    summary = re.findall(r"=+ (.*(?:passed|failed).*) =+", text)
    if not summary:
        sys.exit("Resumo do pytest não encontrado em testes-backend.txt")
    passed = Counter()
    failed = Counter()
    # Progress lines look like "apps\\jobs\\tests\\test_jobs.py ....F.  [ 40%]"; long files wrap onto
    # lines that hold only the result characters.
    current = None
    for line in text.splitlines():
        m = re.match(r"^apps[\\/](\w+)[\\/]\S+\.py\s+([.FEsx]*)", line)
        if m:
            current, marks = m.group(1), m.group(2)
        elif current and re.match(r"^[.FEsx]+\s+\[", line):
            marks = line.split()[0]
        else:
            continue
        passed[current] += marks.count(".")
        failed[current] += marks.count("F") + marks.count("E")
    rows = "".join(
        f"<tr><td>{html.escape(MODULES.get(app, app))}</td><td><code>apps/{app}</code></td><td>{passed[app]}</td><td>{failed[app]}</td></tr>"
        for app in sorted(set(passed) | set(failed))
    )
    table = ("<table><tr><th>Módulo</th><th>Pasta</th><th>Aprovados</th><th>Falhas</th></tr>" + rows
             + f"<tr><th colspan='2'>Total</th><th>{sum(passed.values())}</th><th>{sum(failed.values())}</th></tr></table>")
    s = summary[-1]
    total = sum(passed.values())
    result = (f"{total} testes — todos passaram ({s})" if not sum(failed.values()) else f"{s}")
    return result, table


def figures() -> str:
    parts = []
    for name, caption in CAPTIONS.items():
        if not (EVID / "telas" / name).exists():
            continue
        cls = "phone" if "celular" in name else ""
        parts.append(f'<figure class="{cls}"><img src="../evidencias/telas/{name}" alt=""><figcaption>{html.escape(caption)}'
                     f' <span class="tag">{name}</span></figcaption></figure>')
    return "\n".join(parts)


def browser() -> str:
    for path in (r"C:\Program Files\Google\Chrome\Application\chrome.exe",
                 r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
                 shutil.which("google-chrome") or "", shutil.which("chromium") or ""):
        if path and Path(path).exists():
            return path
    sys.exit("Chrome ou Edge não encontrado para gerar o PDF.")


def main() -> None:
    result, table = backend_results()
    commit = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    today = dt.date.today().strftime("%d/%m/%Y")
    page = (HERE / "documentacao.html").read_text(encoding="utf-8")
    for key, value in {"DATA": today, "COMMIT": commit, "BACK_RESULT": html.escape(result),
                       "BACK_TABLE": table, "FIGURES": figures()}.items():
        page = page.replace("{{" + key + "}}", value)
    final = HERE / "_documentacao_final.html"
    final.write_text(page, encoding="utf-8")
    try:
        subprocess.run([browser(), "--headless=new", "--disable-gpu", "--no-pdf-header-footer",
                        f"--print-to-pdf={OUT}", final.as_uri()], check=True, capture_output=True, timeout=180)
    finally:
        final.unlink(missing_ok=True)
    print(f"PDF gerado: {OUT.relative_to(ROOT)} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
