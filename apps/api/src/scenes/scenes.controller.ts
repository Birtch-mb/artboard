import {
    Controller,
    Get,
    Post,
    Body,
    Patch,
    Param,
    Delete,
    UseGuards,
    Query,
} from '@nestjs/common';
import { ScenesService } from './scenes.service';
import { CreateSceneDto } from './dto/create-scene.dto';
import { UpdateSceneDto } from './dto/update-scene.dto';
import { SplitSceneDto } from './dto/split-scene.dto';
import { AssignSetDto } from './dto/assign-set.dto';
import { AssignAssetDto } from './dto/assign-asset.dto';
import { ReviewSceneDto } from './dto/review-scene.dto';
import { ResolveMatchDto } from './dto/resolve-match.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ProductionMemberGuard } from '../common/guards/production-member.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/types';

@Controller('productions/:productionId')
@UseGuards(JwtAuthGuard, ProductionMemberGuard, RolesGuard)
export class ScenesController {
    constructor(private readonly scenesService: ScenesService) { }

    // --- Scene CRUD via scriptId ---

    @Post('scripts/:scriptId/scenes')
    @Roles(Role.ART_DIRECTOR, Role.PRODUCTION_DESIGNER)
    createScene(
        @Param('productionId') productionId: string,
        @Param('scriptId') scriptId: string,
        @Body() dto: CreateSceneDto,
    ) {
        return this.scenesService.createScene(productionId, scriptId, dto);
    }

    @Get('scripts/:scriptId/scenes')
    listScenes(
        @Param('productionId') productionId: string,
        @Param('scriptId') scriptId: string,
        @Query('changeFlag') changeFlag?: string,
        @Query('setId') setId?: string,
        @Query('needsReview') needsReview?: string,
    ) {
        return this.scenesService.listScenes(productionId, scriptId, { changeFlag, setId, needsReview: needsReview === 'true' });
    }

    @Post('scripts/:scriptId/scenes/auto-assign-sets')
    @Roles(Role.ART_DIRECTOR, Role.PRODUCTION_DESIGNER)
    autoAssignSets(
        @Param('productionId') productionId: string,
        @Param('scriptId') scriptId: string,
    ) {
        return this.scenesService.autoAssignSets(productionId, scriptId);
    }

    // --- Scene operations via sceneId ---

    @Get('scenes/:sceneId')
    getScene(
        @Param('productionId') productionId: string,
        @Param('sceneId') sceneId: string,
    ) {
        return this.scenesService.getScene(productionId, sceneId);
    }

    @Patch('scenes/:sceneId')
    @Roles(Role.ART_DIRECTOR, Role.PRODUCTION_DESIGNER)
    updateScene(
        @Param('productionId') productionId: string,
        @Param('sceneId') sceneId: string,
        @Body() dto: UpdateSceneDto,
    ) {
        return this.scenesService.updateScene(productionId, sceneId, dto);
    }

    @Delete('scenes/:sceneId')
    @Roles(Role.ART_DIRECTOR, Role.PRODUCTION_DESIGNER)
    deleteScene(
        @Param('productionId') productionId: string,
        @Param('sceneId') sceneId: string,
    ) {
        return this.scenesService.deleteScene(productionId, sceneId);
    }

    @Patch('scenes/:sceneId/review')
    @Roles(Role.ART_DIRECTOR)
    reviewScene(
        @Param('productionId') productionId: string,
        @Param('sceneId') sceneId: string,
        @Body() dto: ReviewSceneDto,
    ) {
        return this.scenesService.reviewScene(productionId, sceneId, dto.changeReviewed);
    }

    @Post('scenes/:sceneId/match')
    @Roles(Role.ART_DIRECTOR, Role.PRODUCTION_DESIGNER)
    resolveMatch(
        @Param('productionId') productionId: string,
        @Param('sceneId') sceneId: string,
        @Body() dto: ResolveMatchDto,
    ) {
        return this.scenesService.resolveMatch(productionId, sceneId, dto.accept);
    }

    @Post('scenes/:sceneId/split')
    @Roles(Role.ART_DIRECTOR, Role.PRODUCTION_DESIGNER)
    splitScene(
        @Param('productionId') productionId: string,
        @Param('sceneId') sceneId: string,
        @Body() dto: SplitSceneDto,
    ) {
        return this.scenesService.splitScene(productionId, sceneId, dto);
    }

    @Patch('scenes/:sceneId/set')
    @Roles(Role.ART_DIRECTOR, Role.PRODUCTION_DESIGNER)
    assignSet(
        @Param('productionId') productionId: string,
        @Param('sceneId') sceneId: string,
        @Body() dto: AssignSetDto,
    ) {
        return this.scenesService.assignSet(productionId, sceneId, dto.setId ?? null);
    }

    @Post('scenes/:sceneId/departments/:department')
    @Roles(Role.ART_DIRECTOR, Role.PRODUCTION_DESIGNER)
    setSceneDepartment(
        @Param('productionId') productionId: string,
        @Param('sceneId') sceneId: string,
        @Param('department') department: string,
    ) {
        return this.scenesService.setSceneDepartment(productionId, sceneId, department);
    }

    @Delete('scenes/:sceneId/departments/:department')
    @Roles(Role.ART_DIRECTOR, Role.PRODUCTION_DESIGNER)
    removeSceneDepartment(
        @Param('productionId') productionId: string,
        @Param('sceneId') sceneId: string,
        @Param('department') department: string,
    ) {
        return this.scenesService.removeSceneDepartment(productionId, sceneId, department);
    }

    @Patch('scenes/:sceneId/departments/:department/items')
    @Roles(Role.ART_DIRECTOR, Role.PRODUCTION_DESIGNER)
    setSceneDepartmentItems(
        @Param('productionId') productionId: string,
        @Param('sceneId') sceneId: string,
        @Param('department') department: string,
        @Body() body: { items: string[] },
    ) {
        return this.scenesService.setSceneDepartmentItems(productionId, sceneId, department, body?.items ?? []);
    }

    @Post('scenes/:sceneId/assets')
    @Roles(Role.ART_DIRECTOR, Role.PRODUCTION_DESIGNER, Role.SET_DECORATOR)
    assignAsset(
        @Param('productionId') productionId: string,
        @Param('sceneId') sceneId: string,
        @Body() dto: AssignAssetDto,
    ) {
        return this.scenesService.assignAsset(productionId, sceneId, dto.assetId);
    }

    @Delete('scenes/:sceneId/assets/:assetId')
    @Roles(Role.ART_DIRECTOR, Role.PRODUCTION_DESIGNER)
    removeAsset(
        @Param('productionId') productionId: string,
        @Param('sceneId') sceneId: string,
        @Param('assetId') assetId: string,
    ) {
        return this.scenesService.removeAsset(productionId, sceneId, assetId);
    }

    @Post('scenes/:sceneId/characters')
    @Roles(Role.ART_DIRECTOR, Role.PRODUCTION_DESIGNER)
    assignCharacter(
        @Param('productionId') productionId: string,
        @Param('sceneId') sceneId: string,
        @Body() body: { characterId: string },
    ) {
        return this.scenesService.assignCharacter(productionId, sceneId, body.characterId);
    }

    @Delete('scenes/:sceneId/characters/:characterId')
    @Roles(Role.ART_DIRECTOR, Role.PRODUCTION_DESIGNER)
    removeCharacter(
        @Param('productionId') productionId: string,
        @Param('sceneId') sceneId: string,
        @Param('characterId') characterId: string,
    ) {
        return this.scenesService.removeCharacter(productionId, sceneId, characterId);
    }
}
