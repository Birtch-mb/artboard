import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ProductionMemberGuard } from '../common/guards/production-member.guard';
import { ScenesController } from './scenes.controller';
import { ScenesService } from './scenes.service';
import { SceneKeysService } from './scene-keys.service';

@Module({
    imports: [PrismaModule],
    controllers: [ScenesController],
    providers: [ScenesService, SceneKeysService, ProductionMemberGuard],
    exports: [SceneKeysService],
})
export class ScenesModule { }
