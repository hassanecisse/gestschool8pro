# Textes des e-mails d'authentification (à coller dans Supabase)

Où : Supabase › **Authentication › Emails** (ou *Email Templates*). Pour chaque modèle : collez l'**objet** et le **contenu**, puis **Save**. Ne modifiez pas les éléments entre accolades `{{ … }}` : ce sont les variables de Supabase.

Palette : or et brun, aucun bleu. Le même habillage sert aux six modèles.

---
## 1. Confirm signup (confirmation d'inscription)
**Objet :** Confirmez votre adresse e-mail — GestSchool Pro

```html
<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:auto;padding:24px;background:#FFFBF0;border:1px solid #E8D9A8;border-radius:12px;color:#3B2F12">
  <h2 style="margin:0 0 12px;color:#8A6500">Bienvenue sur GestSchool Pro</h2>
  <p>Bonjour,</p>
  <p>Merci de votre inscription. Pour activer votre compte, confirmez votre adresse e-mail :</p>
  <p style="text-align:center;margin:24px 0"><a href="{{ .ConfirmationURL }}" style="background:#C8961E;color:#ffffff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold">Confirmer mon adresse</a></p>
  <p style="font-size:13px;color:#6B5A2E">Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :<br>{{ .ConfirmationURL }}</p>
  <p style="font-size:13px;color:#6B5A2E">Vous n'êtes pas à l'origine de cette demande ? Ignorez simplement ce message.</p>
  <p style="font-size:12px;color:#8C7A4A;margin-top:20px">GestSchool Pro — Assistance : WhatsApp +223 97 34 12 10</p>
</div>
```

---
## 2. Invite user (invitation)
**Objet :** Vous êtes invité(e) sur GestSchool Pro

```html
<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:auto;padding:24px;background:#FFFBF0;border:1px solid #E8D9A8;border-radius:12px;color:#3B2F12">
  <h2 style="margin:0 0 12px;color:#8A6500">Vous avez été invité(e)</h2>
  <p>Bonjour,</p>
  <p>Vous avez été invité(e) à rejoindre une école sur GestSchool Pro. Acceptez l'invitation et choisissez votre mot de passe :</p>
  <p style="text-align:center;margin:24px 0"><a href="{{ .ConfirmationURL }}" style="background:#C8961E;color:#ffffff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold">Accepter l'invitation</a></p>
  <p style="font-size:13px;color:#6B5A2E">Lien de secours :<br>{{ .ConfirmationURL }}</p>
  <p style="font-size:12px;color:#8C7A4A;margin-top:20px">GestSchool Pro — Assistance : WhatsApp +223 97 34 12 10</p>
</div>
```

---
## 3. Magic link (connexion par lien)
**Objet :** Votre lien de connexion — GestSchool Pro

```html
<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:auto;padding:24px;background:#FFFBF0;border:1px solid #E8D9A8;border-radius:12px;color:#3B2F12">
  <h2 style="margin:0 0 12px;color:#8A6500">Connexion à GestSchool Pro</h2>
  <p>Bonjour,</p>
  <p>Cliquez sur le bouton pour vous connecter. Ce lien est à usage unique.</p>
  <p style="text-align:center;margin:24px 0"><a href="{{ .ConfirmationURL }}" style="background:#C8961E;color:#ffffff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold">Me connecter</a></p>
  <p style="font-size:13px;color:#6B5A2E">Vous n'avez pas demandé cette connexion ? Ignorez ce message : votre compte reste protégé.</p>
  <p style="font-size:12px;color:#8C7A4A;margin-top:20px">GestSchool Pro — Assistance : WhatsApp +223 97 34 12 10</p>
</div>
```

---
## 4. Change email address (changement d'adresse)
**Objet :** Confirmez votre nouvelle adresse e-mail

```html
<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:auto;padding:24px;background:#FFFBF0;border:1px solid #E8D9A8;border-radius:12px;color:#3B2F12">
  <h2 style="margin:0 0 12px;color:#8A6500">Changement d'adresse e-mail</h2>
  <p>Bonjour,</p>
  <p>Vous avez demandé à remplacer l'adresse {{ .Email }} par {{ .NewEmail }}. Confirmez ce changement :</p>
  <p style="text-align:center;margin:24px 0"><a href="{{ .ConfirmationURL }}" style="background:#C8961E;color:#ffffff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold">Confirmer le changement</a></p>
  <p style="font-size:13px;color:#6B5A2E">Vous n'êtes pas à l'origine de cette demande ? Ne cliquez pas et prévenez-nous.</p>
  <p style="font-size:12px;color:#8C7A4A;margin-top:20px">GestSchool Pro — Assistance : WhatsApp +223 97 34 12 10</p>
</div>
```

---
## 5. Reset password (mot de passe oublié)
**Objet :** Réinitialisation de votre mot de passe — GestSchool Pro

```html
<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:auto;padding:24px;background:#FFFBF0;border:1px solid #E8D9A8;border-radius:12px;color:#3B2F12">
  <h2 style="margin:0 0 12px;color:#8A6500">Nouveau mot de passe</h2>
  <p>Bonjour,</p>
  <p>Une réinitialisation de mot de passe a été demandée pour votre compte. Cliquez pour en choisir un nouveau :</p>
  <p style="text-align:center;margin:24px 0"><a href="{{ .ConfirmationURL }}" style="background:#C8961E;color:#ffffff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold">Choisir un nouveau mot de passe</a></p>
  <p style="font-size:13px;color:#6B5A2E">Vous n'avez rien demandé ? Ignorez ce message : votre mot de passe actuel reste valable.</p>
  <p style="font-size:12px;color:#8C7A4A;margin-top:20px">GestSchool Pro — Assistance : WhatsApp +223 97 34 12 10</p>
</div>
```

---
## 6. Reauthentication (confirmation par code)
**Objet :** Votre code de confirmation — GestSchool Pro

```html
<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:auto;padding:24px;background:#FFFBF0;border:1px solid #E8D9A8;border-radius:12px;color:#3B2F12">
  <h2 style="margin:0 0 12px;color:#8A6500">Code de confirmation</h2>
  <p>Bonjour,</p>
  <p>Voici votre code pour confirmer cette opération :</p>
  <p style="text-align:center;margin:24px 0;font-size:30px;letter-spacing:8px;font-weight:bold;color:#8A6500">{{ .Token }}</p>
  <p style="font-size:13px;color:#6B5A2E">Ne communiquez ce code à personne.</p>
  <p style="font-size:12px;color:#8C7A4A;margin-top:20px">GestSchool Pro — Assistance : WhatsApp +223 97 34 12 10</p>
</div>
```

*Les codes à 6 chiffres de connexion (2FA) et les alertes « nouvel appareil » sont envoyés par les fonctions du logiciel, pas par ces modèles.*
