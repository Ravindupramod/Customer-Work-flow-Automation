#!/usr/bin/env bash
# Builds docs/Customer_Message_Triage_Documentation.pdf from the LaTeX source.
# Needs pdflatex with: texlive-latex-recommended, texlive-latex-extra, texlive-pictures, texlive-fonts-recommended
set -euo pipefail
cd "$(dirname "$0")/../docs"
name=Customer_Message_Triage_Documentation
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cp "$name.tex" "$tmp/"
( cd "$tmp"
  pdflatex -interaction=nonstopmode -halt-on-error "$name.tex" >/dev/null
  pdflatex -interaction=nonstopmode -halt-on-error "$name.tex" >/dev/null   # second pass: contents, page refs, title-page graphics
)
cp "$tmp/$name.pdf" "$name.pdf"
echo "Built docs/$name.pdf ($(pdfinfo "$name.pdf" 2>/dev/null | awk '/^Pages/{print $2}') pages)"
