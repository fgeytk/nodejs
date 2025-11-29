/**
 * Script de téléchargement de toutes les œuvres d'art
 * Télécharge les données et les images de la collection
 */

import fsPromises from 'fs/promises';
import fs from 'fs';
import path from 'path';
import https from 'https';
import { fileURLToPath } from 'url';
import axios from 'axios';
import chalk from 'chalk';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configuration API
const API_BASE_URL = 'https://api.artic.edu/api/v1';
const IIIF_BASE_URL = 'https://www.artic.edu/iiif/2';
const API_FIELDS = [
  'id', 'title', 'artist_display', 'date_display', 'medium_display',
  'dimensions', 'image_id', 'thumbnail', 'main_reference_number',
  'department_title', 'artwork_type_title', 'place_of_origin'
].join(',');

// Configuration
const OUTPUT_DIR = path.join(__dirname, '..', 'downloads');
const ARTWORKS_DIR = path.join(OUTPUT_DIR, 'artworks');
const IMAGES_DIR = path.join(OUTPUT_DIR, 'images');
const DATA_FILE = path.join(OUTPUT_DIR, 'all_artworks.json');
const PROGRESS_FILE = path.join(OUTPUT_DIR, 'progress.json');

// Options de téléchargement
const DOWNLOAD_IMAGES = process.argv.includes('--images');
const MAX_PAGES = process.argv.includes('--all') ? Infinity : 10;
const ITEMS_PER_PAGE = 100;
const DELAY_BETWEEN_REQUESTS = 500; // ms

/**
 * Client HTTP
 */
const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
  headers: { 'Content-Type': 'application/json' }
});

/**
 * Récupère une page d'œuvres
 */
async function getArtworks(page, limit) {
  const response = await apiClient.get('/artworks', {
    params: { page, limit, fields: API_FIELDS }
  });
  return response.data;
}

/**
 * Crée les dossiers nécessaires
 */
async function createDirectories() {
  await fsPromises.mkdir(OUTPUT_DIR, { recursive: true });
  await fsPromises.mkdir(ARTWORKS_DIR, { recursive: true });
  if (DOWNLOAD_IMAGES) {
    await fsPromises.mkdir(IMAGES_DIR, { recursive: true });
  }
}

/**
 * Charge ou crée la progression
 */
async function loadProgress() {
  try {
    const data = await fsPromises.readFile(PROGRESS_FILE, 'utf-8');
    return JSON.parse(data);
  } catch {
    return {
      currentPage: 1,
      totalDownloaded: 0,
      lastUpdated: new Date().toISOString()
    };
  }
}

/**
 * Sauvegarde la progression
 */
async function saveProgress(progress) {
  progress.lastUpdated = new Date().toISOString();
  await fsPromises.writeFile(PROGRESS_FILE, JSON.stringify(progress, null, 2));
}

/**
 * Télécharge une image
 */
function downloadImage(url, filepath) {
  return new Promise((resolve, reject) => {
    https.get(url, (response) => {
      if (response.statusCode === 200) {
        const fileStream = fs.createWriteStream(filepath);
        response.pipe(fileStream);
        fileStream.on('finish', () => {
          fileStream.close();
          resolve();
        });
      } else {
        reject(new Error(`Échec du téléchargement: ${response.statusCode}`));
      }
    }).on('error', reject);
  });
}

/**
 * Télécharge les œuvres page par page
 */
async function downloadArtworks() {
  try {
    console.log(chalk.bold.cyan('\n' + '═'.repeat(80)));
    console.log(chalk.bold.yellow('  📥 TÉLÉCHARGEMENT DES ŒUVRES D\'ART'.padStart(50)));
    console.log(chalk.bold.cyan('═'.repeat(80) + '\n'));

    await createDirectories();
    const progress = await loadProgress();

    console.log(chalk.blue(`ℹ️  Mode: ${DOWNLOAD_IMAGES ? 'Données + Images' : 'Données uniquement'}`));
    console.log(chalk.blue(`ℹ️  Pages à télécharger: ${MAX_PAGES === Infinity ? 'Toutes' : MAX_PAGES}`));
    console.log(chalk.blue(`ℹ️  Reprise depuis la page: ${progress.currentPage}`));
    console.log(chalk.gray('─'.repeat(80)) + '\n');

    let allArtworks = [];
    let totalPages = 1;
    let currentPage = progress.currentPage;

    // Récupération de la première page pour connaître le total
    console.log(chalk.blue('ℹ️  Récupération des informations de pagination...'));
    const firstPage = await getArtworks(1, ITEMS_PER_PAGE);
    totalPages = Math.min(firstPage.pagination.total_pages, MAX_PAGES);

    console.log(chalk.green(`\n✅ ${firstPage.pagination.total} œuvres disponibles`));
    console.log(chalk.blue(`ℹ️  ${totalPages} pages à télécharger (${ITEMS_PER_PAGE} par page)`));
    console.log(chalk.gray('─'.repeat(80)) + '\n');

    // Téléchargement page par page
    while (currentPage <= totalPages) {
      try {
        console.log(`\n📄 Page ${currentPage}/${totalPages}...`);

        const data = await getArtworks(currentPage, ITEMS_PER_PAGE);
        const artworks = data.data;

        console.log(chalk.green(`\n✅ ${artworks.length} œuvres récupérées`));

        // Sauvegarde de chaque œuvre individuellement
        for (const artwork of artworks) {
          // Sauvegarde des données JSON
          const artworkFile = path.join(ARTWORKS_DIR, `${artwork.id}.json`);
          await fsPromises.writeFile(artworkFile, JSON.stringify(artwork, null, 2));

          // Téléchargement de l'image si demandé
          if (DOWNLOAD_IMAGES && artwork.image_id) {
            try {
              const imageUrl = `${IIIF_BASE_URL}/${artwork.image_id}/full/843,/0/default.jpg`;
              const imagePath = path.join(IMAGES_DIR, `${artwork.id}.jpg`);
              
              // Vérifier si l'image existe déjà
              try {
                await fsPromises.access(imagePath);
              } catch {
                await downloadImage(imageUrl, imagePath);
                console.log(chalk.green(`  ✓ Image téléchargée: ${artwork.id}.jpg`));
              }
            } catch (error) {
              console.log(chalk.yellow(`  ⚠️  Impossible de télécharger l'image ${artwork.id}: ${error.message}`));
            }
          }
        }

        allArtworks.push(...artworks);
        progress.totalDownloaded = allArtworks.length;
        progress.currentPage = currentPage + 1;

        // Sauvegarde de la progression
        await saveProgress(progress);

        // Sauvegarde du fichier complet périodiquement
        if (currentPage % 5 === 0) {
          await fsPromises.writeFile(DATA_FILE, JSON.stringify(allArtworks, null, 2));
          console.log(chalk.blue(`\nℹ️  💾 Sauvegarde intermédiaire: ${allArtworks.length} œuvres`));
        }

        currentPage++;

        // Délai entre les requêtes pour ne pas surcharger l'API
        if (currentPage <= totalPages) {
          await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_REQUESTS));
        }

      } catch (error) {
        console.log(chalk.red(`\n❌ Erreur page ${currentPage}: ${error.message}`));
        // Sauvegarde avant d'arrêter
        await saveProgress(progress);
        await fsPromises.writeFile(DATA_FILE, JSON.stringify(allArtworks, null, 2));
        throw error;
      }
    }

    // Sauvegarde finale
    await fsPromises.writeFile(DATA_FILE, JSON.stringify(allArtworks, null, 2));
    console.log('\n' + chalk.gray('─'.repeat(80)));
    console.log(chalk.bold.green('\n✨ Téléchargement terminé !'));
    console.log(chalk.blue(`\nℹ️  Total: ${allArtworks.length} œuvres`));
    console.log(chalk.blue(`ℹ️  Fichiers JSON: ${ARTWORKS_DIR}`));
    if (DOWNLOAD_IMAGES) {
      console.log(chalk.blue(`ℹ️  Images: ${IMAGES_DIR}`));
    }
    console.log(chalk.blue(`ℹ️  Données complètes: ${DATA_FILE}`));

    // Statistiques
    console.log(chalk.gray('\n─'.repeat(80)));
    console.log('\n📊 Statistiques:');
    const stats = {
      total: allArtworks.length,
      withImages: artworks.filter(a => a.image_id).length,
      withArtist: artworks.filter(a => a.artist_display).length,
      departments: [...new Set(artworks.map(a => a.department_title).filter(Boolean))].length
    };
    console.log(`  • Œuvres avec images: ${stats.withImages}`);
    console.log(`  • Œuvres avec artiste: ${stats.withArtist}`);
    console.log(`  • Départements: ${stats.departments}\n`);

  } catch (error) {
    console.log(chalk.red(`\n❌ ERREUR: ${error.message}\n`));
    process.exit(1);
  }
}

// Message d'aide
if (process.argv.includes('--help')) {
  console.log('\n📥 Téléchargeur d\'œuvres d\'art');
  console.log('\nUsage:');
  console.log('  npm run download              # Télécharge 10 pages (données uniquement)');
  console.log('  npm run download -- --all     # Télécharge TOUTES les pages');
  console.log('  npm run download -- --images  # Télécharge aussi les images');
  console.log('  npm run download -- --all --images  # Tout télécharger');
  console.log('\nOptions:');
  console.log('  --all      Télécharge toutes les pages (sinon limité à 10)');
  console.log('  --images   Télécharge aussi les images (sinon données uniquement)');
  console.log('  --help     Affiche ce message\n');
  process.exit(0);
}

// Exécution
downloadArtworks();
