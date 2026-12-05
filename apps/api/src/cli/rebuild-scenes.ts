/**
 * Rebuild the scenes and scene keys of whole productions from their stored
 * script PDFs, using the current parser. For productions uploaded before the
 * parser could read scene numbers. Refuses productions with breakdown work.
 *
 *   node apps/api/dist/cli/rebuild-scenes.js <productionId> [...]
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { ScriptsService } from '../scripts/scripts.service';

async function main() {
    const productionIds = process.argv.slice(2);
    if (productionIds.length === 0) {
        console.error('Usage: node apps/api/dist/cli/rebuild-scenes.js <productionId> [...]');
        process.exit(2);
    }
    const app = await NestFactory.createApplicationContext(AppModule, { logger: ['log', 'warn', 'error'] });
    try {
        const scripts = app.get(ScriptsService);
        for (const id of productionIds) {
            console.log(`${id}: ${JSON.stringify(await scripts.rebuildProductionScenes(id))}`);
        }
    } finally {
        await app.close();
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
