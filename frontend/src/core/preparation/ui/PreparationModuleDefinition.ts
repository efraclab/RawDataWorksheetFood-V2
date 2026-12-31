import type { ComponentType } from "react";

export interface PreparationModuleDefinition {
  /** Stable V2 preparation module identity. */
  readonly id: string;

  /** UI display name. */
  readonly title: string;

  /** Optional UI metadata. */
  readonly color?: string;

  /** React component responsible for the preparation module UI. */
  readonly component: ComponentType<any>;

  /**
   * Existing backend preparation types represented by this module.
   * Core uses these only for generic worksheet restoration/persistence.
   */
  readonly preparationType?: string;

  /** Existing backend calculation type represented by this module. */
  readonly calculationType?: string;

  /**
   * ERP group codes (TRN205.TRN2GROUPCD) handled by this module. When a
   * parameter belongs to one of these groups the module opens automatically.
   */
  readonly groupCodes?: readonly string[];

  /** Test codes (TRN205.TRN2HEADER) handled by this module; take priority over groupCodes. */
  readonly paraCodes?: readonly string[];
}