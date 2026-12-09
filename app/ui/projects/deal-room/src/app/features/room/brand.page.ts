import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { RoomApi } from '@wc/api/lib/domains/room/room.api';
import type { BrandPalette, BrandProfile } from '@wc/api/lib/domains/room/room.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { WcDateTimePipe } from '@wc/ui/lib/format/pipes';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { ROOM, problemText, roomContext } from './room-context';
import { SectionTabs } from './section-tabs.component';

@Component({
  selector: 'dr-brand',
  imports: [WcPageHeader, WcSkeleton, WcState, WcButton, TranslocoPipe, WcDateTimePipe, FormsModule, SectionTabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./room.scss', './brand.page.scss'],
  templateUrl: './brand.page.html',
})
export class BrandPage {
  private readonly api = inject(RoomApi);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = roomContext();
  protected readonly ROOM = ROOM;

  protected readonly profile = signal<BrandProfile | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly saving = signal(false);

  protected readonly primaryColor = signal('#1D4A33');
  protected readonly accentColor = signal('#BF9659');
  protected readonly paletteId = signal('forest-gold');
  protected readonly logoText = signal('');
  protected readonly logoDataUrl = signal<string | undefined>(undefined);

  protected readonly canEdit = computed(() => this.profile()?.access.brand === 'edit');

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const data = await firstValueFrom(this.api.getBrand(this.ctx.roomId()));
      this.sync(data);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  private sync(data: BrandProfile): void {
    this.profile.set(data);
    this.primaryColor.set(data.primaryColor);
    this.accentColor.set(data.accentColor);
    this.paletteId.set(data.paletteId);
    this.logoText.set(data.logoText);
    this.logoDataUrl.set(data.logoDataUrl);
    this.applyBrandTokens(data.primaryColor, data.accentColor);
  }

  protected pickPalette(p: BrandPalette): void {
    if (!this.canEdit()) return;
    this.paletteId.set(p.id);
    this.primaryColor.set(p.primaryColor);
    this.accentColor.set(p.accentColor);
  }

  protected onColorEdit(): void {
    this.paletteId.set('custom');
  }

  protected onLogoSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') this.logoDataUrl.set(reader.result);
    };
    reader.readAsDataURL(file);
  }

  protected clearLogo(): void {
    this.logoDataUrl.set(undefined);
  }

  protected async save(): Promise<void> {
    const current = this.profile();
    if (!current || !this.canEdit() || this.saving()) return;
    this.saving.set(true);
    try {
      const saved = await firstValueFrom(
        this.api.updateBrand(this.ctx.roomId(), current.version, {
          primaryColor: this.primaryColor(),
          accentColor: this.accentColor(),
          paletteId: this.paletteId(),
          logoText: this.logoText().trim(),
          ...(this.logoDataUrl() ? { logoDataUrl: this.logoDataUrl() } : {}),
        }),
      );
      this.sync(saved);
      this.toast.show({ tone: 'success', message: this.i18n.translate('room.brand.saved') });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('room.brand.failed')) });
    } finally {
      this.saving.set(false);
    }
  }

  private applyBrandTokens(primary: string, accent: string): void {
    const root = globalThis.document?.documentElement;
    if (!root) return;
    root.style.setProperty('--dr-brand-primary', primary);
    root.style.setProperty('--dr-brand-accent', accent);
  }
}
