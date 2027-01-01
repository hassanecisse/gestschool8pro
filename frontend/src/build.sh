#!/bin/bash
# Assemble le fichier unique : tête HTML + modules JS + démarrage
cd "$(dirname "$0")"
node -e "const f=require('fs');f.writeFileSync('/tmp/legal.js','const LEGAL='+JSON.stringify({cgu:f.readFileSync('../../docs/CGU.md','utf8'),conf:f.readFileSync('../../docs/CONFIDENTIALITE.md','utf8')})+';\n')"
cat /tmp/legal.js 10_utils.js 11_qr.js 20_sim.js 30_supa.js 40_core.js 50_public.js 60_ecole.js 65_apps.js 66_roles.js 67_controle.js 68_scolaire.js 6895_notation.js 69_scolaire2.js 695_extras.js 695_import_global.js 695_raccourcis.js 696_pro.js 697_lot8a.js 698_lot8b.js 6985_charts.js 6986_legal.js 6987_petite_enfance.js 6988_verrouillage.js 699_lot9.js 700_studio.js 701_studio_ui.js 702_presence.js 703_examens_qr.js 704_lot16.js 705_lot17.js 706_assistant2.js 707_notation_ui.js 708_exemple.js 720_cpt_ref.js 721_cpt_moteur.js 722_cpt_data.js 723_cpt_export.js 724_cpt_ui.js 725_cpt_saisie.js 726_cpt_etats.js 727_cpt_import.js 70_admin.js > /tmp/saas_all.js
echo 'boot();' >> /tmp/saas_all.js
node --check /tmp/saas_all.js || exit 1
OUT=../gestion_scolaire_saas.html
cat 00_head.html /tmp/saas_all.js > $OUT; echo '</script></body></html>' >> $OUT
echo BUILD_OK $(wc -c < $OUT)
