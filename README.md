# QualityTrack — Suivi des Événements Qualité

Plateforme centrale de suivi des événements qualité par département, avec authentification, tableau de bord, filtres avancés et export Excel.

---

## Fonctionnalités

- **Authentification** via Supabase (inscription / connexion sécurisée)
- **Gestion des rôles** : Administrateur, Qualité, Utilisateur
- **Tableau de bord** avec indicateurs clés (KPI) et graphiques interactifs
- **Gestion des départements** : création, modification, suppression
- **Types d'événements personnalisables** : Déviation, CAPA, Réclamation, Action CC, Action maîtrise de risque, Remarque d'amélioration, Autres…
- **Formulaire de saisie** complet avec historisation des modifications
- **Vue liste** avec filtres avancés (type, département, statut, dates, responsable)
- **Vue détail** avec historique des modifications
- **Export Excel** des événements filtrés
- **Interface moderne** (thème sombre, glassmorphism, responsive)

---

## Structure du projet

```
quality-events-app/
├── index.html          # Application SPA (Single Page Application)
├── css/
│   └── styles.css      # Styles modernes, futuristes et responsive
├── js/
│   ├── config.js       # Configuration Supabase (URL + clé)
│   └── app.js          # Logique métier complète
├── assets/             # Images / icônes personnalisées (optionnel)
└── README.md           # Ce fichier
```

---

## Prérequis

- Un compte [Supabase](https://supabase.com) (gratuit)
- Un compte [GitHub](https://github.com) (gratuit)
- Un compte [Netlify](https://www.netlify.com) (gratuit)
- [Node.js](https://nodejs.org) installé sur votre PC (pour `npx serve` en local)

---

## Étape 1 — Configurer Supabase

### 1.1 Créer un projet

1. Allez sur [https://app.supabase.com](https://app.supabase.com)
2. Cliquez sur **New Project**
3. Donnez un nom à votre projet (ex: `quality-track`)
4. Choisissez une région proche de vous (ex: `West Europe` pour la France)
5. Attendez la fin de la mise en service (environ 2 minutes)

### 1.2 Récupérer vos identifiants

1. Dans le menu latéral, allez dans **Project Settings > API**
2. Copiez les deux valeurs suivantes :
   - `URL` (ex: `https://xxxxxxxxxxxx.supabase.co`)
   - `anon public` (clé publique, commence par `eyJ...`)
3. Vous les collerez dans le fichier `js/config.js` plus tard

### 1.3 Créer les tables (SQL Editor)

1. Dans le menu latéral, cliquez sur **SQL Editor**
2. Créez une **New query**
3. Collez le script SQL ci-dessous **entièrement**
4. Cliquez sur **Run**

```sql
-- ============================================================
--  QualityTrack — Schéma complet
-- ============================================================

-- Table des profils utilisateurs
CREATE TABLE IF NOT EXISTS user_profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    full_name TEXT,
    role TEXT NOT NULL DEFAULT 'utilisateur' CHECK (role IN ('admin', 'qualité', 'utilisateur')),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Table des départements
CREATE TABLE IF NOT EXISTS departments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    description TEXT,
    created_by UUID REFERENCES auth.users(id),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Table des types d'événements
CREATE TABLE IF NOT EXISTS event_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Table des événements qualité
CREATE TABLE IF NOT EXISTS quality_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type_id UUID REFERENCES event_types(id) ON DELETE SET NULL,
    department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
    date DATE NOT NULL,
    description TEXT NOT NULL,
    action TEXT NOT NULL,
    responsible TEXT NOT NULL,
    planned_date DATE NOT NULL,
    completion_date DATE,
    root_cause TEXT NOT NULL,
    recurrence TEXT,
    status TEXT NOT NULL DEFAULT 'En cours' CHECK (status IN ('En cours', 'Réalisé')),
    created_by UUID REFERENCES auth.users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Table d'historique des modifications
CREATE TABLE IF NOT EXISTS event_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID REFERENCES quality_events(id) ON DELETE CASCADE,
    field_name TEXT NOT NULL,
    old_value TEXT,
    new_value TEXT,
    changed_by UUID REFERENCES auth.users(id),
    changed_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index pour accélérer les requêtes fréquentes
CREATE INDEX IF NOT EXISTS idx_events_type ON quality_events(type_id);
CREATE INDEX IF NOT EXISTS idx_events_dept ON quality_events(department_id);
CREATE INDEX IF NOT EXISTS idx_events_status ON quality_events(status);
CREATE INDEX IF NOT EXISTS idx_events_date ON quality_events(date);
CREATE INDEX IF NOT EXISTS idx_history_event ON event_history(event_id);

-- ============================================================
--  Row Level Security (RLS)
-- ============================================================

ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE quality_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_history ENABLE ROW LEVEL SECURITY;

-- user_profiles
CREATE POLICY "Lecture profils autorisée" ON user_profiles
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Mise à jour profil personnel" ON user_profiles
    FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

CREATE POLICY "Admin modifie tous les profils" ON user_profiles
    FOR ALL TO authenticated USING (
        EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin')
    );

CREATE POLICY "Insertion profil personnel" ON user_profiles
    FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);

-- departments
CREATE POLICY "Lecture départements" ON departments
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Admin/Qualité écrit départements" ON departments
    FOR ALL TO authenticated USING (
        EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role IN ('admin', 'qualité'))
    );

-- event_types
CREATE POLICY "Lecture types" ON event_types
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Admin/Qualité écrit types" ON event_types
    FOR ALL TO authenticated USING (
        EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role IN ('admin', 'qualité'))
    );

-- quality_events
CREATE POLICY "Lecture événements" ON quality_events
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Création événements" ON quality_events
    FOR INSERT TO authenticated WITH CHECK (
        EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role IN ('admin', 'qualité', 'utilisateur'))
    );

CREATE POLICY "Admin/Qualité modifie événements" ON quality_events
    FOR UPDATE TO authenticated USING (
        EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role IN ('admin', 'qualité'))
    );

CREATE POLICY "Propriétaire modifie son événement" ON quality_events
    FOR UPDATE TO authenticated USING (created_by = auth.uid()) WITH CHECK (created_by = auth.uid());

CREATE POLICY "Admin/Propriétaire supprime" ON quality_events
    FOR DELETE TO authenticated USING (
        created_by = auth.uid() OR
        EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin')
    );

-- event_history
CREATE POLICY "Lecture historique" ON event_history
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Insertion historique" ON event_history
    FOR INSERT TO authenticated WITH CHECK (auth.uid() = changed_by);

-- ============================================================
--  Trigger : création automatique du profil utilisateur
--  (optionnel mais recommandé)
-- ============================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.user_profiles (id, email, full_name, role)
    VALUES (
        NEW.id,
        NEW.email,
        COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email),
        'utilisateur'
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Supprimer le trigger s'il existe déjà pour éviter les doublons
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================
--  Données de démonstration (optionnel)
-- ============================================================

INSERT INTO event_types (name, description) VALUES
    ('Déviation', 'Écart par rapport à une procédure ou norme'),
    ('CAPA', 'Corrective Action / Preventive Action'),
    ('Réclamation', 'Réclamation client ou interne'),
    ('Action CC', 'Action de contrôle et de conformité'),
    ('Action maîtrise de risque', 'Action pour réduire un risque identifié'),
    ('Remarque d’amélioration', 'Suggestion d’amélioration continue'),
    ('Autre événement qualité', 'Événement qualité personnalisé')
ON CONFLICT DO NOTHING;
```

5. Le message `Success. No rows returned` doit apparaître.

### 1.4 Activer l'authentification par email

1. Allez dans **Authentication > Providers**
2. Vérifiez que **Email** est activé (par défaut oui)
3. (Optionnel) Désactivez **Confirm email** si vous voulez que les inscriptions soient immédiates sans confirmation par email

---

## Étape 2 — Configurer l'application locale

### 2.1 Modifier le fichier de configuration

1. Ouvrez le fichier `js/config.js` dans un éditeur de texte (VS Code, Notepad++, etc.)
2. Remplacez les deux valeurs par celles copiées à l'étape 1.2 :

```javascript
const SUPABASE_URL = 'https://votre-projet.supabase.co';
const SUPABASE_ANON_KEY = 'votre-cle-anon-publique';
```

Exemple réel :
```javascript
const SUPABASE_URL = 'https://abcd1234efgh5678.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...';
```

### 2.2 Tester en local

Ouvrez un terminal dans le dossier `quality-events-app` et lancez un serveur local :

```bash
# Avec Node.js (npx)
npx serve .

# Ou avec Python 3
python -m http.server 8000

# Ou avec PHP
php -S localhost:8000
```

Puis ouvrez [http://localhost:8000](http://localhost:8000) dans votre navigateur.

> **Important** : L'application doit être servie par un serveur local (`http://localhost`) et non ouverte directement en double-cliquant sur `index.html` (protocole `file://`), car les appels réseau vers Supabase seraient bloqués par CORS.

---

## Étape 3 — Déployer sur Netlify via GitHub

### 3.1 Initialiser un dépôt Git local

Dans un terminal, placez-vous dans le dossier `quality-events-app` :

```bash
cd quality-events-app

# Initialiser Git
git init

# Ajouter tous les fichiers
git add .

# Premier commit
git commit -m "Initial commit : QualityTrack v1.0"
```

### 3.2 Créer un dépôt sur GitHub

1. Connectez-vous sur [https://github.com](https://github.com)
2. Cliquez sur le **+** en haut à droite > **New repository**
3. Nom du dépôt : `quality-track` (ou autre)
4. Laissez **Public** sélectionné
5. Ne cochez **PAS** "Add a README" ni les autres options
6. Cliquez sur **Create repository**
7. Copiez l'URL du dépôt (HTTPS) affichée : `https://github.com/VOTRE-USER/quality-track.git`

### 3.3 Pousser le code vers GitHub

Dans votre terminal (toujours dans `quality-events-app`) :

```bash
# Lier le dépôt distant (remplacez par votre URL)
git remote add origin https://github.com/VOTRE-USER/quality-track.git

# Renommer la branche principale
git branch -M main

# Pousser le code
git push -u origin main
```

Entrez vos identifiants GitHub si demandé.

### 3.4 Connecter GitHub à Netlify

1. Allez sur [https://app.netlify.com](https://app.netlify.com)
2. Cliquez sur **Add new site > Import an existing project**
3. Choisissez **GitHub** comme fournisseur Git
4. Autorisez Netlify à accéder à vos dépôts si c'est la première fois
5. Cherchez et sélectionnez `quality-track`
6. Netlify détecte automatiquement que c'est un site statique
7. Cliquez sur **Deploy site**

### 3.5 Vérifier le déploiement

- Netlify construit et déploie automatiquement en quelques secondes
- Cliquez sur le lien de prévisualisation (ex: `https://quality-track-123abc.netlify.app`)
- Vous devriez voir l'écran de connexion de QualityTrack

### 3.6 Configurer les variables d'environnement (optionnel)

Même si les clés Supabase sont directement dans `js/config.js`, vous pouvez si vous le souhaitez les sécuriser via une **Edge Function** ou simplement les laisser dans le fichier JS (la clé `anon` est publique par conception de Supabase ; la sécurité est assurée par les RLS).

Pour modifier la config après déploiement :
1. Modifiez `js/config.js` en local
2. Committez et poussez : `git add . && git commit -m "Mise à jour config" && git push`
3. Netlify redéploie automatiquement

---

## Sécurité et rôles

| Rôle | Permissions |
|------|-------------|
| **Administrateur** | Tout lire, tout créer, tout modifier, tout supprimer, gérer les utilisateurs |
| **Qualité** | Tout lire, créer/modifier/supprimer départements, types et événements |
| **Utilisateur** | Tout lire, créer des événements, modifier/supprimer **ses propres** événements |

### Comment promouvoir un utilisateur en admin

1. Inscrivez-vous via l'interface
2. Allez dans **Supabase Dashboard > Table Editor > user_profiles**
3. Trouvez votre utilisateur et changez `role` en `admin`
4. Rechargez l'application

---

## Dépannage

| Problème | Solution |
|----------|----------|
| `CORS error` dans la console | Vérifiez que vous utilisez un serveur local (`http://localhost`) et non `file://` |
| `Invalid API key` | Vérifiez `SUPABASE_ANON_KEY` dans `js/config.js` |
| `new row violates RLS` | Vérifiez que les RLS policies ont bien été exécutées dans le SQL Editor |
| Profil non créé après inscription | Vérifiez que le trigger `on_auth_user_created` est présent dans Supabase |
| Graphiques vides | Chart.js nécessite une connexion internet (CDN) ; vérifiez votre réseau |
| Export Excel ne marche pas | SheetJS est chargé via CDN ; vérifiez votre connexion |

---

## Technologies utilisées

- **Frontend** : HTML5, CSS3, Vanilla JavaScript (ES6+)
- **Backend/BaaS** : Supabase (PostgreSQL + Auth + Realtime)
- **Icônes** : Lucide (CDN)
- **Graphiques** : Chart.js 4 (CDN)
- **Export Excel** : SheetJS (CDN)
- **Hébergement** : Netlify (déploiement continu depuis GitHub)

---

## Licence

Ce projet est fourni en l'état pour un usage interne professionnel. Vous êtes libre de le modifier et l'adapter à vos besoins.

---

**Besoin d'aide ?** Consultez la [documentation Supabase](https://supabase.com/docs) ou la [documentation Netlify](https://docs.netlify.com).
