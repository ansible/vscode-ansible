/**
 * Guide to add settings:
 *
 * 1. Add appropriate setting type in the desired section (particular interface)
 * 2. Add the setting(s) to `ExtensionSetting` at appropriate nested level
 * 3. Go to `settingsManager.ts` and add the appropriate change
 */

export type IContainerEngine = "auto" | "podman" | "docker";

export type IPullPolicy = "always" | "missing" | "never" | "tag";

interface ExtensionSettingsType {
  [name: string]:
    | ExtensionSettingsType
    | string
    | boolean
    | number
    | string[]
    | IContainerEngine
    | IPullPolicy
    | IVolumeMounts[];
}

export interface ExtensionSettings extends ExtensionSettingsType {
  ansible: {
    path: string;
    useFullyQualifiedCollectionNames: boolean;
  };
  config: {
    path: string;
  };
  completion: {
    enabled: boolean;
    provideRedirectModules: boolean;
    provideModuleOptionAliases: boolean;
  };
  validation: {
    enabled: boolean;
    lint: {
      enabled: boolean;
      path: string;
      arguments: string;
      autoFixOnSave: boolean;
      maxConcurrentProcesses: number;
    };
  };
  executionEnvironment: {
    enabled: boolean;
    containerEngine: IContainerEngine;
    image: string;
    pull: { policy: IPullPolicy; arguments: string };
    volumeMounts: Array<IVolumeMounts>;
    containerOptions: string;
  };
  python: { interpreterPath: string; activationScript: string };
}

export interface IVolumeMounts {
  src: string;
  dest: string;
  options: string | undefined;
}

/**
 * Interface for ansible settings
 */
export interface SettingsEntry {
  [name: string]:
    | {
        default: string | boolean | number;
        description: string;
      }
    | SettingsEntry
    | string
    | boolean
    | number
    | Array<IVolumeMounts>;
}

/**
 * Interface for execution environment settings
 */
interface ExecutionEnvironmentSettingsWithDescription extends SettingsEntry {
  containerEngine: {
    default: IContainerEngine;
    description: string;
  };
  enabled: { default: boolean; description: string };
  image: { default: string; description: string };
  pull: {
    policy: { default: IPullPolicy; description: string };
    arguments: { default: string; description: string };
  };
  volumeMounts: { default: Array<IVolumeMounts>; description: string };
  containerOptions: { default: string; description: string };
}

export interface ExtensionSettingsWithDescriptionBase {
  [key: string]: SettingsEntry | string | boolean | number;
}

export interface ExtensionSettingsWithDescription extends ExtensionSettingsWithDescriptionBase {
  ansible: AnsibleSettingsWithDescription;
  config: ConfigSettingsWithDescription;
  completion: CompletionSettingsWithDescription;
  validation: ValidationSettingsWithDescription;
  executionEnvironment: ExecutionEnvironmentSettingsWithDescription;
  python: PythonSettingsWithDescription;
}

interface AnsibleSettingsWithDescription extends SettingsEntry {
  path: {
    default: string;
    description: string;
  };
  useFullyQualifiedCollectionNames: {
    default: boolean;
    description: string;
  };
}

interface ConfigSettingsWithDescription extends SettingsEntry {
  path: {
    default: string;
    description: string;
  };
}

/**
 * Interface for python settings
 */
interface PythonSettingsWithDescription extends SettingsEntry {
  interpreterPath: {
    default: string;
    description: string;
  };
  activationScript: {
    default: string;
    description: string;
  };
}

/**
 * Interface for completion settings
 */
interface CompletionSettingsWithDescription extends SettingsEntry {
  enabled: {
    default: boolean;
    description: string;
  };
  provideRedirectModules: {
    default: boolean;
    description: string;
  };
  provideModuleOptionAliases: {
    default: boolean;
    description: string;
  };
}

/**
 * Interface for validation settings
 */
interface ValidationSettingsWithDescription extends SettingsEntry {
  enabled: {
    default: boolean;
    description: string;
  };
  lint: {
    enabled: {
      default: boolean;
      description: string;
    };
    path: {
      default: string;
      description: string;
    };
    arguments: {
      default: string;
      description: string;
    };
    autoFixOnSave: {
      default: boolean;
      description: string;
    };
    maxConcurrentProcesses: {
      default: number;
      description: string;
    };
  };
}
