# 🎨 Art Institute of Chicago - Téléchargeur d'œuvres

Programme Node.js pour télécharger toutes les œuvres d'art et leurs images depuis l'API du Art Institute of Chicago.

## 📦 Installation

```bash
npm install
```

## 🚀 Utilisation

### 1️⃣ Télécharger les données (JSON)

```bash
# Télécharge 10 pages (1000 œuvres)
npm run download

# Télécharge TOUTES les pages (130 000+ œuvres) ⚠️ TRÈS LONG
npm run download -- --all

# Avec images incluses (télécharge tout en une fois)
npm run download -- --images

# Tout télécharger avec images
npm run download -- --all --images
```

### 2️⃣ Télécharger uniquement les images

```bash
# Télécharge les images pour tous les fichiers JSON déjà téléchargés
npm run download-images
```

**📌 Processus recommandé :**
1. `npm run download` → Télécharge les données JSON
2. `npm run download-images` → Télécharge les images correspondantes

## 📁 Structure des fichiers téléchargés

```
downloads/
├── artworks/              # Fichiers JSON individuels (un par œuvre)
│   ├── 161.json
│   ├── 16568.json
│   └── ...
├── images/                # Images JPG (843px de largeur)
│   ├── 161.jpg
│   ├── 16568.jpg
│   └── ...
├── all_artworks.json      # Toutes les œuvres dans un seul fichier
├── progress.json          # Progression du téléchargement JSON
└── image_progress.json    # Progression du téléchargement images
```

## ⚙️ Options du téléchargeur

- `--all` : Télécharge toutes les pages au lieu de 10
- `--images` : Inclut le téléchargement des images
- `--help` : Affiche l'aide

## 🔄 Reprise automatique

Les téléchargements peuvent être interrompus et repris :
- La progression est sauvegardée automatiquement
- Relancez la même commande pour continuer
- Les fichiers déjà téléchargés sont ignorés

## 📊 Informations

- **API** : https://api.artic.edu/api/v1/artworks
- **Collection** : ~130 000 œuvres
- **Format images** : JPG, 843px de largeur
- **Téléchargements simultanés** : 5 images à la fois
- **Délai entre requêtes** : 500ms

## 🔗 Liens utiles

- API Documentation : https://api.artic.edu/docs/
- Site du musée : https://www.artic.edu/

## 📄 Licence

Ce code est sous licence MIT. Les données et images sont propriété du Art Institute of Chicago.
