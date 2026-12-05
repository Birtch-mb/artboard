import { IsBoolean } from 'class-validator';

export class ResolveMatchDto {
    /** true: same scene as the suggested one from the previous version. false: a new scene. */
    @IsBoolean()
    accept: boolean;
}
