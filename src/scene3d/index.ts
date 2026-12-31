/**
 * BeanTelligence — `@scene3d` Public Module Entry Point ("Botanical Daylight Craft")
 */

export { BrewStage3D } from './BrewStage3D.ts';
export type { BrewStage3DOptions } from './BrewStage3D.ts';

export { loadBeanjaminV2Asset } from './effects/BeanjaminV2Rig.ts';

export {
  BrewEffects,
  computeKettleBrewRestX,
  computeKettlePourPivot,
  preloadKettleModel,
} from './effects/BrewEffects.ts';
export type {
  BrewEffectsUpdateParams,
  PourImpactPoint,
} from './effects/BrewEffects.ts';

export {
  COUNTER_TOP_Y,
  createSunlitCafeEnvironmentCube,
  SCALE_DECK_Y,
  SunlitBarDiorama,
  WELCOME_CUP_ANCHOR,
  WELCOME_KETTLE_ANCHOR,
} from './environment/sunlitStudio.ts';

export { createVesselRig } from './vessels/vesselFactory.ts';
export type {
  VesselPourEnvelope,
  VesselRig,
  VesselUpdateParams,
} from './vessels/vesselFactory.ts';

export {
  detectRendererBackend,
  QualityGovernor,
} from './QualityGovernor.ts';
export type { QualityGovernorOptions } from './QualityGovernor.ts';

export {
  createDeformableDiscGeometry,
  createLatheGeometry,
  createTubeAlongCurveGeometry,
  sampleCatmullRom3D,
  updateDeformableSlurryDisc,
} from './geometry/lathe.ts';
export type {
  DeformableDiscHandle,
  DeformableDiscOptions,
  LatheGeometryOptions,
  LatheModulator,
  LathePoint,
  Point3,
  SlurryDeformParams,
  TubeGeometryOptions,
} from './geometry/lathe.ts';

export {
  DEFAULT_SCENE3D_STATE,
  KILN_POP_PALETTE,
  SUNLIT_PALETTE,
  SUNLIT_SAFE_ZONES,
} from './sceneTypes.ts';
export type {
  BarIntentFocus,
  BeanjaminMood,
  BrewMethodId,
  BrewStageDiagnostics,
  BrewTechniqueId,
  CameraPreset,
  ExtractionPointSample,
  QualitySnapshot,
  QualityTier,
  RendererBackend,
  RoastLevel,
  Scene3DPhase,
  Scene3DState,
  StageDisplayMode,
  ViewportMode,
  ViewportSafeArea,
  XBloomMachineState,
  XBloomReadoutTelemetry,
} from './sceneTypes.ts';
