import { useId, type ComponentType, type ReactElement, type ReactNode } from 'react';
import {
  A2UI_PROTOCOL_VERSION,
  isPlainRecord,
  isSafeUrl,
  resolveContextObject,
  type ComponentNode,
  type RendererToAgentMessage,
  type SurfaceStore,
} from '@speakui/core';
import {
  Button as AriaButton,
  Checkbox as AriaCheckbox,
  FieldError as AriaFieldError,
  Group as AriaGroup,
  Input as AriaInput,
  Label as AriaLabel,
  Link as AriaLink,
  ListBox as AriaListBox,
  ListBoxItem as AriaListBoxItem,
  NumberField as AriaNumberField,
  Popover as AriaPopover,
  Select as AriaSelect,
  SelectValue as AriaSelectValue,
  Slider as AriaSlider,
  SliderOutput as AriaSliderOutput,
  SliderThumb as AriaSliderThumb,
  SliderTrack as AriaSliderTrack,
  Text as AriaText,
  TextField as AriaTextField,
} from 'react-aria-components';
import { AgentMarkdownStream } from './AgentMarkdownStream.js';
import {
  extractBoundPath,
  useBoundValue,
  useCheckValidation,
  useSurfaceDataPath,
} from './hooks.js';

export interface CatalogComponentProps {
  readonly node: ComponentNode;
  readonly surfaceId: string;
  readonly store: SurfaceStore;
  readonly index?: number | undefined;
  readonly renderChildren: () => ReactNode;
  readonly onAction?: ((envelope: RendererToAgentMessage) => void) | undefined;
  readonly onError?: ((envelope: RendererToAgentMessage) => void) | undefined;
}

export type CatalogRegistry = Readonly<Record<string, ComponentType<CatalogComponentProps>>>;

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:focus-visible:outline-indigo-400';

interface ResolvedAccessibility {
  readonly hidden: boolean;
  readonly label: string | undefined;
  readonly description: string | undefined;
  readonly live: 'off' | 'polite' | 'assertive' | undefined;
}

function useAccessibility(
  store: SurfaceStore,
  surfaceId: string,
  node: ComponentNode,
  index?: number,
): ResolvedAccessibility {
  const a11y = node['@accessibility'];
  const rawLabel = useBoundValue(store, surfaceId, a11y?.label, index);
  const rawDesc = useBoundValue(store, surfaceId, a11y?.description, index);
  const rawHidden = useBoundValue(store, surfaceId, a11y?.hidden, index);

  return {
    hidden: rawHidden === true,
    label: typeof rawLabel === 'string' && rawLabel.length > 0 ? rawLabel : undefined,
    description: typeof rawDesc === 'string' && rawDesc.length > 0 ? rawDesc : undefined,
    live: a11y?.live,
  };
}

function toDisplayString(val: unknown): string {
  if (typeof val === 'string') {
    return val;
  }
  if (typeof val === 'number' || typeof val === 'boolean') {
    return String(val);
  }
  return '';
}

function ColumnComponent({
  node,
  surfaceId,
  store,
  index,
  renderChildren,
}: CatalogComponentProps): ReactElement | null {
  const a11y = useAccessibility(store, surfaceId, node, index);
  if (a11y.hidden) return null;

  return (
    <div
      className="flex flex-col gap-3"
      aria-label={a11y.label}
      aria-live={a11y.live}
      data-a2ui-id={node.id}
    >
      {renderChildren()}
    </div>
  );
}

function RowComponent({
  node,
  surfaceId,
  store,
  index,
  renderChildren,
}: CatalogComponentProps): ReactElement | null {
  const a11y = useAccessibility(store, surfaceId, node, index);
  if (a11y.hidden) return null;

  return (
    <div
      className="flex flex-row flex-wrap items-end gap-3"
      aria-label={a11y.label}
      aria-live={a11y.live}
      data-a2ui-id={node.id}
    >
      {renderChildren()}
    </div>
  );
}

function CardComponent({
  node,
  surfaceId,
  store,
  index,
  renderChildren,
}: CatalogComponentProps): ReactElement | null {
  const a11y = useAccessibility(store, surfaceId, node, index);
  if (a11y.hidden) return null;

  const className =
    'rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900';

  if (a11y.label !== undefined) {
    const landmarkLabel = index !== undefined ? `${a11y.label} ${index + 1}` : a11y.label;
    return (
      <section
        aria-label={landmarkLabel}
        aria-live={a11y.live}
        data-a2ui-id={node.id}
        className={className}
      >
        {renderChildren()}
      </section>
    );
  }

  return (
    <div aria-live={a11y.live} data-a2ui-id={node.id} className={className}>
      {renderChildren()}
    </div>
  );
}

function DividerComponent({
  node,
  surfaceId,
  store,
  index,
}: CatalogComponentProps): ReactElement | null {
  const a11y = useAccessibility(store, surfaceId, node, index);
  if (a11y.hidden) return null;

  return (
    <hr
      aria-label={a11y.label}
      className="my-2 border-slate-200 dark:border-slate-800"
      data-a2ui-id={node.id}
    />
  );
}

function ListComponent({
  node,
  surfaceId,
  store,
  index,
  renderChildren,
}: CatalogComponentProps): ReactElement | null {
  const a11y = useAccessibility(store, surfaceId, node, index);
  if (a11y.hidden) return null;

  return (
    <ul
      aria-label={a11y.label ?? 'List'}
      aria-live={a11y.live}
      data-a2ui-id={node.id}
      className="m-0 flex list-none flex-col gap-2 p-0"
    >
      {renderChildren()}
    </ul>
  );
}

function TextComponent({
  node,
  surfaceId,
  store,
  index,
}: CatalogComponentProps): ReactElement | null {
  const a11y = useAccessibility(store, surfaceId, node, index);
  const textValue = toDisplayString(useBoundValue(store, surfaceId, node['text'], index));
  if (a11y.hidden) return null;

  const variant = typeof node['variant'] === 'string' ? node['variant'] : 'body';
  const commonProps = {
    'aria-label': a11y.label,
    'aria-live': a11y.live,
    'data-a2ui-id': node.id,
  };

  switch (variant) {
    case 'h1':
      return (
        <h1
          {...commonProps}
          className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50"
        >
          {textValue}
        </h1>
      );
    case 'h2':
      return (
        <h2
          {...commonProps}
          className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50"
        >
          {textValue}
        </h2>
      );
    case 'h3':
      return (
        <h3 {...commonProps} className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          {textValue}
        </h3>
      );
    case 'h4':
      return (
        <h4 {...commonProps} className="text-base font-semibold text-slate-900 dark:text-slate-100">
          {textValue}
        </h4>
      );
    case 'caption':
      return (
        <p {...commonProps} className="text-xs text-slate-600 dark:text-slate-400">
          {textValue}
        </p>
      );
    default:
      return (
        <p {...commonProps} className="text-sm text-slate-800 dark:text-slate-200">
          {textValue}
        </p>
      );
  }
}

function BadgeComponent({
  node,
  surfaceId,
  store,
  index,
}: CatalogComponentProps): ReactElement | null {
  const a11y = useAccessibility(store, surfaceId, node, index);
  const rawContent = node['text'] !== undefined ? node['text'] : node['label'];
  const content = toDisplayString(useBoundValue(store, surfaceId, rawContent, index));
  if (a11y.hidden) return null;

  return (
    <span
      aria-label={a11y.label}
      aria-live={a11y.live}
      data-a2ui-id={node.id}
      className="inline-flex w-fit items-center rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-medium text-indigo-900 dark:bg-indigo-950 dark:text-indigo-200"
    >
      {content}
    </span>
  );
}

function ImageComponent({
  node,
  surfaceId,
  store,
  index,
}: CatalogComponentProps): ReactElement | null {
  const a11y = useAccessibility(store, surfaceId, node, index);
  const rawUrl = node['url'] ?? node['src'] ?? node['imageUrl'];
  const resolvedUrl = toDisplayString(useBoundValue(store, surfaceId, rawUrl, index));
  const resolvedAlt = toDisplayString(
    useBoundValue(store, surfaceId, node['alt'] ?? node['description'], index),
  );
  if (a11y.hidden) return null;

  if (!isSafeUrl(resolvedUrl)) {
    return (
      <div
        role="status"
        data-a2ui-id={node.id}
        className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
      >
        Blocked unsafe image URL for {node.id}
      </div>
    );
  }

  return (
    <img
      src={resolvedUrl}
      alt={a11y.label ?? resolvedAlt ?? ''}
      data-a2ui-id={node.id}
      className="max-h-72 w-auto rounded-lg object-cover"
    />
  );
}

function LinkComponent({
  node,
  surfaceId,
  store,
  index,
}: CatalogComponentProps): ReactElement | null {
  const a11y = useAccessibility(store, surfaceId, node, index);
  const rawUrl = node['url'] ?? node['href'];
  const resolvedUrl = toDisplayString(useBoundValue(store, surfaceId, rawUrl, index));
  const rawLabel = node['label'] ?? node['text'] ?? resolvedUrl;
  const label = toDisplayString(useBoundValue(store, surfaceId, rawLabel, index));
  if (a11y.hidden) return null;

  if (!isSafeUrl(resolvedUrl)) {
    return (
      <span
        role="status"
        data-a2ui-id={node.id}
        className="text-xs text-amber-800 dark:text-amber-300"
      >
        Blocked unsafe link URL
      </span>
    );
  }

  return (
    <AriaLink
      href={resolvedUrl}
      {...(resolvedUrl.startsWith('https:')
        ? { target: '_blank', rel: 'noopener noreferrer' }
        : {})}
      {...(a11y.label !== undefined ? { 'aria-label': a11y.label } : {})}
      data-a2ui-id={node.id}
      className={`inline-flex items-center text-sm font-medium text-indigo-700 underline underline-offset-2 hover:text-indigo-900 dark:text-indigo-300 dark:hover:text-indigo-100 ${FOCUS_RING}`}
    >
      {label}
    </AriaLink>
  );
}

function MarkdownTextComponent({
  node,
  surfaceId,
  store,
  index,
}: CatalogComponentProps): ReactElement | null {
  const a11y = useAccessibility(store, surfaceId, node, index);
  const rawContent = node['text'] ?? node['content'];
  const content = toDisplayString(useBoundValue(store, surfaceId, rawContent, index));
  if (a11y.hidden) return null;

  return (
    <div data-a2ui-id={node.id} aria-live={a11y.live}>
      <AgentMarkdownStream
        content={content}
        isStreaming={node['isStreaming'] === true}
        label={a11y.label ?? `Markdown text ${node.id}`}
      />
    </div>
  );
}

function ButtonComponent({
  node,
  surfaceId,
  store,
  index,
  onAction,
}: CatalogComponentProps): ReactElement | null {
  const errorId = useId();
  const a11y = useAccessibility(store, surfaceId, node, index);
  const checks = useCheckValidation(store, surfaceId, node['@checks'], index);
  const rawLabel = node['label'] ?? node['text'] ?? node.id;
  const label = toDisplayString(useBoundValue(store, surfaceId, rawLabel, index));
  if (a11y.hidden) return null;

  const handlePress = (): void => {
    const rawAction = node['action'];
    let actionName = node.id;
    let contextTemplate: Record<string, unknown> = {};
    let userMessage: string | undefined;

    if (typeof rawAction === 'string' && rawAction.length > 0) {
      actionName = rawAction;
    } else if (isPlainRecord(rawAction)) {
      if (typeof rawAction['name'] === 'string' && rawAction['name'].length > 0) {
        actionName = rawAction['name'];
      }
      if (isPlainRecord(rawAction['context'])) {
        contextTemplate = rawAction['context'];
      }
      if (typeof rawAction['userMessage'] === 'string') {
        userMessage = rawAction['userMessage'];
      }
    }

    const surface = store.getSurface(surfaceId);
    const resolvedContext = resolveContextObject(contextTemplate, {
      dataModel: surface?.dataModel ?? {},
      ...(index !== undefined ? { index } : {}),
    });

    const metadata = surface?.sendDataModel ? { dataModel: surface.dataModel } : undefined;

    const envelope: RendererToAgentMessage = {
      version: A2UI_PROTOCOL_VERSION,
      action: {
        surfaceId,
        sourceComponentId: node.id,
        name: actionName,
        context: resolvedContext,
        timestamp: new Date().toISOString(),
        ...(userMessage !== undefined ? { userMessage } : {}),
        ...(metadata !== undefined ? { metadata } : {}),
      },
    };
    onAction?.(envelope);
  };

  return (
    <div className="flex flex-col gap-1" data-a2ui-id={node.id}>
      <AriaButton
        type="button"
        isDisabled={!checks.valid || node['disabled'] === true}
        {...(a11y.label !== undefined ? { 'aria-label': a11y.label } : {})}
        {...(!checks.valid ? { 'aria-describedby': errorId } : {})}
        onPress={handlePress}
        className={`inline-flex w-fit items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
      >
        {label || a11y.label || node.id}
      </AriaButton>
      {!checks.valid ? (
        <p id={errorId} role="alert" className="text-xs text-red-700 dark:text-red-300">
          {checks.messages.join(' ')}
        </p>
      ) : null}
    </div>
  );
}

function TextFieldComponent({
  node,
  surfaceId,
  store,
  index,
}: CatalogComponentProps): ReactElement | null {
  const a11y = useAccessibility(store, surfaceId, node, index);
  const checks = useCheckValidation(store, surfaceId, node['@checks'], index);
  const boundPath = extractBoundPath(node['value']);
  const boundVal = useSurfaceDataPath(store, surfaceId, boundPath);
  const fallbackVal = useBoundValue(
    store,
    surfaceId,
    boundPath === undefined ? node['value'] : undefined,
    index,
  );
  const label = toDisplayString(
    useBoundValue(store, surfaceId, node['label'] ?? a11y.label ?? node.id, index),
  );
  if (a11y.hidden) return null;

  const currentValue = toDisplayString(boundPath !== undefined ? boundVal : fallbackVal);

  return (
    <AriaTextField
      value={currentValue}
      onChange={(nextVal) => {
        if (boundPath !== undefined) {
          store.setDataAtPath(surfaceId, boundPath, nextVal);
        }
      }}
      isInvalid={!checks.valid}
      {...(a11y.label !== undefined ? { 'aria-label': a11y.label } : {})}
      data-a2ui-id={node.id}
      className="flex flex-col gap-1"
    >
      <AriaLabel className="text-sm font-medium text-slate-800 dark:text-slate-200">
        {label}
      </AriaLabel>
      <AriaInput
        className={`rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 ${FOCUS_RING}`}
      />
      {a11y.description ? (
        <AriaText slot="description" className="text-xs text-slate-600 dark:text-slate-400">
          {a11y.description}
        </AriaText>
      ) : null}
      {!checks.valid ? (
        <AriaFieldError className="text-xs text-red-700 dark:text-red-300">
          {checks.messages.join(' ')}
        </AriaFieldError>
      ) : null}
    </AriaTextField>
  );
}

function NumberFieldComponent({
  node,
  surfaceId,
  store,
  index,
}: CatalogComponentProps): ReactElement | null {
  const a11y = useAccessibility(store, surfaceId, node, index);
  const checks = useCheckValidation(store, surfaceId, node['@checks'], index);
  const boundPath = extractBoundPath(node['value']);
  const boundVal = useSurfaceDataPath(store, surfaceId, boundPath);
  const fallbackVal = useBoundValue(
    store,
    surfaceId,
    boundPath === undefined ? node['value'] : undefined,
    index,
  );
  const label = toDisplayString(
    useBoundValue(store, surfaceId, node['label'] ?? a11y.label ?? node.id, index),
  );
  if (a11y.hidden) return null;

  const rawNum = boundPath !== undefined ? boundVal : fallbackVal;
  const currentNum = typeof rawNum === 'number' && Number.isFinite(rawNum) ? rawNum : 0;
  const minValue = typeof node['min'] === 'number' ? node['min'] : undefined;
  const maxValue = typeof node['max'] === 'number' ? node['max'] : undefined;
  const step = typeof node['step'] === 'number' ? node['step'] : 1;

  return (
    <AriaNumberField
      value={currentNum}
      {...(minValue !== undefined ? { minValue } : {})}
      {...(maxValue !== undefined ? { maxValue } : {})}
      step={step}
      isInvalid={!checks.valid}
      {...(a11y.label !== undefined ? { 'aria-label': a11y.label } : {})}
      onChange={(nextNum) => {
        if (boundPath !== undefined && Number.isFinite(nextNum)) {
          store.setDataAtPath(surfaceId, boundPath, nextNum);
        }
      }}
      data-a2ui-id={node.id}
      className="flex flex-col gap-1"
    >
      <AriaLabel className="text-sm font-medium text-slate-800 dark:text-slate-200">
        {label}
      </AriaLabel>
      <AriaGroup className="inline-flex w-fit items-center overflow-hidden rounded-lg border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950">
        <AriaButton
          slot="decrement"
          className={`px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 ${FOCUS_RING}`}
        >
          -
        </AriaButton>
        <AriaInput
          className={`w-20 bg-transparent px-2 py-1.5 text-center text-sm text-slate-900 dark:text-slate-100 ${FOCUS_RING}`}
        />
        <AriaButton
          slot="increment"
          className={`px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 ${FOCUS_RING}`}
        >
          +
        </AriaButton>
      </AriaGroup>
      {a11y.description ? (
        <AriaText slot="description" className="text-xs text-slate-600 dark:text-slate-400">
          {a11y.description}
        </AriaText>
      ) : null}
      {!checks.valid ? (
        <AriaFieldError className="text-xs text-red-700 dark:text-red-300">
          {checks.messages.join(' ')}
        </AriaFieldError>
      ) : null}
    </AriaNumberField>
  );
}

function SliderComponent({
  node,
  surfaceId,
  store,
  index,
}: CatalogComponentProps): ReactElement | null {
  const a11y = useAccessibility(store, surfaceId, node, index);
  const boundPath = extractBoundPath(node['value']);
  const boundVal = useSurfaceDataPath(store, surfaceId, boundPath);
  const fallbackVal = useBoundValue(
    store,
    surfaceId,
    boundPath === undefined ? node['value'] : undefined,
    index,
  );
  const label = toDisplayString(
    useBoundValue(store, surfaceId, node['label'] ?? a11y.label ?? node.id, index),
  );
  if (a11y.hidden) return null;

  const minValue = typeof node['min'] === 'number' ? node['min'] : 0;
  const maxValue = typeof node['max'] === 'number' ? node['max'] : 100;
  const step = typeof node['step'] === 'number' ? node['step'] : 1;
  const rawNum = boundPath !== undefined ? boundVal : fallbackVal;
  const currentNum = typeof rawNum === 'number' && Number.isFinite(rawNum) ? rawNum : minValue;

  return (
    <AriaSlider
      value={currentNum}
      minValue={minValue}
      maxValue={maxValue}
      step={step}
      {...(a11y.label !== undefined ? { 'aria-label': a11y.label } : {})}
      onChange={(nextVal) => {
        if (boundPath !== undefined && typeof nextVal === 'number') {
          store.setDataAtPath(surfaceId, boundPath, nextVal);
        }
      }}
      data-a2ui-id={node.id}
      className="flex min-w-52 flex-col gap-1.5"
    >
      <div className="flex items-center justify-between gap-2 text-sm">
        <AriaLabel className="font-medium text-slate-800 dark:text-slate-200">{label}</AriaLabel>
        <AriaSliderOutput className="font-mono text-xs text-slate-600 dark:text-slate-300" />
      </div>
      <AriaSliderTrack className="relative flex h-6 w-full cursor-pointer items-center">
        <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700" />
        <AriaSliderThumb
          aria-label={a11y.label ?? label}
          className={`top-1/2 h-4 w-4 rounded-full border-2 border-indigo-600 bg-white shadow-sm dark:border-indigo-400 dark:bg-slate-900 ${FOCUS_RING}`}
        />
      </AriaSliderTrack>
      {a11y.description ? (
        <p className="text-xs text-slate-600 dark:text-slate-400">{a11y.description}</p>
      ) : null}
    </AriaSlider>
  );
}

function CheckboxComponent({
  node,
  surfaceId,
  store,
  index,
}: CatalogComponentProps): ReactElement | null {
  const a11y = useAccessibility(store, surfaceId, node, index);
  const checks = useCheckValidation(store, surfaceId, node['@checks'], index);
  const boundPath = extractBoundPath(node['value']);
  const boundVal = useSurfaceDataPath(store, surfaceId, boundPath);
  const fallbackVal = useBoundValue(
    store,
    surfaceId,
    boundPath === undefined ? node['value'] : undefined,
    index,
  );
  const label = toDisplayString(
    useBoundValue(store, surfaceId, node['label'] ?? a11y.label ?? node.id, index),
  );
  if (a11y.hidden) return null;

  const isSelected = (boundPath !== undefined ? boundVal : fallbackVal) === true;

  return (
    <div className="flex flex-col gap-1" data-a2ui-id={node.id}>
      <AriaCheckbox
        isSelected={isSelected}
        isInvalid={!checks.valid}
        {...(a11y.label !== undefined ? { 'aria-label': a11y.label } : {})}
        onChange={(checked) => {
          if (boundPath !== undefined) {
            store.setDataAtPath(surfaceId, boundPath, checked);
          }
        }}
        className="group flex cursor-pointer items-center gap-2 text-sm text-slate-800 dark:text-slate-200"
      >
        <div
          className={`flex h-4 w-4 items-center justify-center rounded border border-slate-400 bg-white transition group-data-[selected]:border-indigo-600 group-data-[selected]:bg-indigo-600 dark:border-slate-600 dark:bg-slate-950 ${FOCUS_RING}`}
        >
          {isSelected ? (
            <span aria-hidden="true" className="text-[11px] font-bold text-white">
              ✓
            </span>
          ) : null}
        </div>
        <span>{label}</span>
      </AriaCheckbox>
      {!checks.valid ? (
        <p role="alert" className="text-xs text-red-700 dark:text-red-300">
          {checks.messages.join(' ')}
        </p>
      ) : null}
    </div>
  );
}

interface SelectOption {
  readonly id: string;
  readonly label: string;
}

function normalizeSelectOptions(raw: unknown): readonly SelectOption[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const options: SelectOption[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      options.push({ id: item, label: item });
    } else if (
      isPlainRecord(item) &&
      typeof item['value'] === 'string' &&
      typeof item['label'] === 'string'
    ) {
      options.push({ id: item['value'], label: item['label'] });
    }
  }
  return options;
}

function SelectComponent({
  node,
  surfaceId,
  store,
  index,
}: CatalogComponentProps): ReactElement | null {
  const a11y = useAccessibility(store, surfaceId, node, index);
  const checks = useCheckValidation(store, surfaceId, node['@checks'], index);
  const boundPath = extractBoundPath(node['value']);
  const boundVal = useSurfaceDataPath(store, surfaceId, boundPath);
  const fallbackVal = useBoundValue(
    store,
    surfaceId,
    boundPath === undefined ? node['value'] : undefined,
    index,
  );
  const label = toDisplayString(
    useBoundValue(store, surfaceId, node['label'] ?? a11y.label ?? node.id, index),
  );
  const rawOptions = useBoundValue(store, surfaceId, node['options'], index);
  if (a11y.hidden) return null;

  const options = normalizeSelectOptions(rawOptions);
  const currentValue = toDisplayString(boundPath !== undefined ? boundVal : fallbackVal);
  const selectedKey = currentValue.length > 0 ? currentValue : null;

  return (
    <AriaSelect
      selectedKey={selectedKey}
      isInvalid={!checks.valid}
      {...(a11y.label !== undefined ? { 'aria-label': a11y.label } : {})}
      onSelectionChange={(key) => {
        if (boundPath !== undefined && key !== null) {
          store.setDataAtPath(surfaceId, boundPath, String(key));
        }
      }}
      data-a2ui-id={node.id}
      className="flex flex-col gap-1"
    >
      <AriaLabel className="text-sm font-medium text-slate-800 dark:text-slate-200">
        {label}
      </AriaLabel>
      <AriaButton
        className={`flex w-fit min-w-44 items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 ${FOCUS_RING}`}
      >
        <AriaSelectValue />
        <span aria-hidden="true" className="text-xs opacity-70">
          ▾
        </span>
      </AriaButton>
      <AriaPopover className="min-w-44 rounded-lg border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
        <AriaListBox className="outline-none">
          {options.map((opt) => (
            <AriaListBoxItem
              key={opt.id}
              id={opt.id}
              className="cursor-pointer rounded-md px-2.5 py-1.5 text-sm text-slate-800 outline-none data-[focused]:bg-indigo-600 data-[focused]:text-white dark:text-slate-100"
            >
              {opt.label}
            </AriaListBoxItem>
          ))}
        </AriaListBox>
      </AriaPopover>
      {a11y.description ? (
        <AriaText slot="description" className="text-xs text-slate-600 dark:text-slate-400">
          {a11y.description}
        </AriaText>
      ) : null}
      {!checks.valid ? (
        <AriaFieldError className="text-xs text-red-700 dark:text-red-300">
          {checks.messages.join(' ')}
        </AriaFieldError>
      ) : null}
    </AriaSelect>
  );
}

/**
 * Trusted A2UI v1.0 basic component catalog backed by `react-aria-components`.
 */
export const BASIC_CATALOG: CatalogRegistry = {
  Column: ColumnComponent,
  Row: RowComponent,
  Card: CardComponent,
  Divider: DividerComponent,
  List: ListComponent,
  Text: TextComponent,
  Badge: BadgeComponent,
  Image: ImageComponent,
  Link: LinkComponent,
  MarkdownText: MarkdownTextComponent,
  Button: ButtonComponent,
  TextField: TextFieldComponent,
  NumberField: NumberFieldComponent,
  Slider: SliderComponent,
  Checkbox: CheckboxComponent,
  CheckBox: CheckboxComponent,
  Select: SelectComponent,
  ChoicePicker: SelectComponent,
};
