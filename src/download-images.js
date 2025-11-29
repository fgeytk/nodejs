/**
 * Script de téléchargement des images uniquement
 * Télécharge les images pour tous les fichiers JSON existants
 */

import fsPromises from 'fs/promises';
import fs from 'fs';
import path from 'path';
import https from 'https';
import http from 'http';
import { fileURLToPath } from 'url';
import chalk from 'chalk';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configuration
const ARTWORKS_DIR = path.join(__dirname, '..', 'downloads', 'artworks');
const IMAGES_DIR = path.join(__dirname, '..', 'downloads', 'images');
const PROGRESS_FILE = path.join(__dirname, '..', 'downloads', 'image_progress.json');
const IIIF_BASE_URL = 'https://www.artic.edu/iiif/2';

// Options
const CONCURRENT_DOWNLOADS = 5; // Nombre de téléchargements simultanés
const RETRY_ATTEMPTS = 3;
const IMAGE_SIZE = '/full/843,/0/default.jpg'; // Taille moyenne

/**
 * Télécharge une image avec retry
 */
async function downloadImage(imageId, artworkId, retries = RETRY_ATTEMPTS) {
  const imageUrl = `${IIIF_BASE_URL}/${imageId}${IMAGE_SIZE}`;
  const imagePath = path.join(IMAGES_DIR, `${artworkId}.jpg`);

  // Vérifier si l'image existe déjà
  try {
    await fsPromises.access(imagePath);
    return { success: true, skipped: true };
  } catch {
    // L'image n'existe pas, on continue
  }

  return new Promise((resolve) => {
    const protocol = imageUrl.startsWith('https') ? https : http;
    
    protocol.get(imageUrl, (response) => {
      if (response.statusCode === 200) {
        const fileStream = fs.createWriteStream(imagePath);
        response.pipe(fileStream);
        
        fileStream.on('finish', () => {
          fileStream.close();
          resolve({ success: true, skipped: false });
        });
        
        fileStream.on('error', async (error) => {
          try {
            await fsPromises.unlink(imagePath);
          } catch {}
          
          if (retries > 0) {
            await new Promise(r => setTimeout(r, 1000));
            resolve(await downloadImage(imageId, artworkId, retries - 1));
          } else {
            resolve({ success: false, error: error.message });
          }
        });
      } else if (response.statusCode === 404) {
        resolve({ success: false, error: 'Image non disponible (404)' });
      } else if (retries > 0) {
        setTimeout(async () => {
          resolve(await downloadImage(imageId, artworkId, retries - 1));
        }, 1000);
      } else {
        resolve({ success: false, error: `HTTP ${response.statusCode}` });
      }
    }).on('error', async (error) => {
      if (retries > 0) {
        await new Promise(r => setTimeout(r, 1000));
        resolve(await downloadImage(imageId, artworkId, retries - 1));
      } else {
        resolve({ success: false, error: error.message });
      }
    });
  });
}

/**
 * Charge la progression
 */
async function loadProgress() {
  try {
    const data = await fsPromises.readFile(PROGRESS_FILE, 'utf-8');
    return JSON.parse(data);
  } catch {
    return {
      downloaded: [],
      failed: [],
      skipped: []
    };
  }
}

/**
 * Sauvegarde la progression
 */
async function saveProgress(progress) {
  await fsPromises.writeFile(PROGRESS_FILE, JSON.stringify(progress, null, 2));
}

/**
 * Traite un batch d'images
 */
async function processBatch(artworks, startIndex, progress, stats) {
  const batch = artworks.slice(startIndex, startIndex + CONCURRENT_DOWNLOADS);
  
  const promises = batch.map(async (artwork) => {
    const result = await downloadImage(artwork.imageId, artwork.id);
    
    if (result.success) {
      if (result.skipped) {
        progress.skipped.push(artwork.id);
        stats.skipped++;
      } else {
        progress.downloaded.push(artwork.id);
        stats.downloaded++;
        console.log(chalk.green(`  ✓ ${artwork.id}.jpg`));
      }
    } else {
      progress.failed.push({ id: artwork.id, error: result.error });
      stats.failed++;
      console.log(chalk.red(`  ✗ ${artwork.id}: ${result.error}`));
    }
  });

  await Promise.all(promises);
}

/**
 * Affiche la progression
 */
function displayProgress(current, total, stats) {
  const percent = ((current / total) * 100).toFixed(1);
  const bar = '█'.repeat(Math.floor(percent / 2)) + '░'.repeat(50 - Math.floor(percent / 2));
  
  process.stdout.write('\r' + ' '.repeat(100) + '\r');
  process.stdout.write(
    chalk.cyan(`📊 Progression: [${bar}] ${percent}% `) +
    chalk.green(`✓ ${stats.downloaded} `) +
    chalk.yellow(`⊘ ${stats.skipped} `) +
    chalk.red(`✗ ${stats.failed}`)
  );
}

/**
 * Fonction principale
 */
async function downloadAllImages() {
  try {
    console.log(chalk.bold.cyan('\n' + '═'.repeat(80)));
    console.log(chalk.bold.yellow('  🖼️  TÉLÉCHARGEMENT DES IMAGES'.padStart(50)));
    console.log(chalk.bold.cyan('═'.repeat(80) + '\n'));

    // Créer le dossier images
    await fsPromises.mkdir(IMAGES_DIR, { recursive: true });

    // Charger la progression
    const progress = await loadProgress();

    console.log(chalk.blue('ℹ️  Lecture des fichiers JSON...'));
    
    // Lire tous les fichiers JSON
    const files = await fsPromises.readdir(ARTWORKS_DIR);
    const jsonFiles = files.filter(f => f.endsWith('.json'));
    
    console.log(chalk.green(`✅ ${jsonFiles.length} fichiers JSON trouvés\n`));

    // Extraire les IDs d'images
    const artworks = [];
    for (const file of jsonFiles) {
      try {
        const content = await fsPromises.readFile(path.join(ARTWORKS_DIR, file), 'utf-8');
        const artwork = JSON.parse(content);
        
        if (artwork.image_id) {
          artworks.push({
            id: artwork.id,
            imageId: artwork.image_id
          });
        }
      } catch (error) {
        console.log(chalk.red(`⚠️  Erreur lecture ${file}: ${error.message}`));
      }
    }

    console.log(chalk.green(`✅ ${artworks.length} œuvres avec images identifiées`));
    console.log(chalk.blue(`ℹ️  Téléchargements simultanés: ${CONCURRENT_DOWNLOADS}`));
    console.log(chalk.gray('─'.repeat(80) + '\n'));

    // Statistiques
    const stats = {
      downloaded: 0,
      skipped: 0,
      failed: 0
    };

    // Télécharger par batch
    for (let i = 0; i < artworks.length; i += CONCURRENT_DOWNLOADS) {
      await processBatch(artworks, i, progress, stats);
      displayProgress(Math.min(i + CONCURRENT_DOWNLOADS, artworks.length), artworks.length, stats);
      
      // Sauvegarder la progression tous les 50 téléchargements
      if ((i / CONCURRENT_DOWNLOADS) % 10 === 0) {
        await saveProgress(progress);
      }
    }

    // Sauvegarde finale
    await saveProgress(progress);

    console.log('\n\n' + chalk.gray('─'.repeat(80)));
    console.log(chalk.bold.green('\n✨ Téléchargement terminé !\n'));
    console.log(chalk.cyan('📊 Résumé:'));
    console.log(chalk.green(`  ✓ Téléchargées: ${stats.downloaded}`));
    console.log(chalk.yellow(`  ⊘ Déjà présentes: ${stats.skipped}`));
    console.log(chalk.red(`  ✗ Échecs: ${stats.failed}`));
    console.log(chalk.blue(`\n📁 Dossier: ${IMAGES_DIR}`));

    if (progress.failed.length > 0) {
      console.log(chalk.yellow(`\n⚠️  ${progress.failed.length} images n'ont pas pu être téléchargées`));
      console.log(chalk.gray(`   Voir: ${PROGRESS_FILE}`));
    }

    console.log('\n');

  } catch (error) {
    console.error(chalk.red('\n❌ ERREUR:'), error.message);
    process.exit(1);
  }
}

// Exécution
downloadAllImages();
