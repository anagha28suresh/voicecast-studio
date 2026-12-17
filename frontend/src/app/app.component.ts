import { DatePipe, NgFor, NgIf } from '@angular/common';
import { ChangeDetectorRef, Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';

interface PodcastDraft {
  title: string;
  selectedTopic: string;
  relatedTopics: string[];
  script: string;
  demoMode: boolean;
}

interface VoiceCastWindow extends Window {
  voicecastConfig?: {
    apiBaseUrl?: string;
    demoMode?: boolean;
  };
}

interface PodcastEpisode extends PodcastDraft {
  id: string;
  idea: string;
  tone: string;
  durationMinutes: number;
  createdAt: string;
}

interface StudioStatus {
  demoMode: boolean;
  persistentStorage: boolean;
}

interface SpeechResultAlternative {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  readonly [index: number]: SpeechResultAlternative;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: Event) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface SpeechRecognitionWindow extends Window {
  SpeechRecognition?: new () => BrowserSpeechRecognition;
  webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [DatePipe, FormsModule, NgFor, NgIf],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent implements OnInit, OnDestroy {
  @ViewChild('soundtrackPlayer') private soundtrackElement?: ElementRef<HTMLAudioElement>;

  private readonly localDemoMode = (window as VoiceCastWindow).voicecastConfig?.demoMode
    ?? window.location.hostname.endsWith('.github.io');
  readonly apiBaseUrl = (
    (window as VoiceCastWindow).voicecastConfig?.apiBaseUrl
    || (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
      ? 'http://localhost:5200'
      : window.location.origin)
  ).replace(/\/+$/, '');
  readonly tones = ['Warm and thoughtful', 'Curious and conversational', 'Upbeat and playful', 'Calm and reflective'];
  readonly durations = [1, 2, 3, 5];

  idea = '';
  tone = this.tones[1];
  durationMinutes = 2;
  title = '';
  selectedTopic = '';
  relatedTopics: string[] = [];
  script = '';
  demoMode = true;
  persistentStorage = false;
  studioReady = false;
  canInstallApp = false;
  isListening = false;
  isListeningForEdit = false;
  isGenerating = false;
  isRevising = false;
  isSaving = false;
  isPlaying = false;
  revisionInstruction = '';
  interimTranscript = '';
  error = '';
  notice = '';
  episodes: PodcastEpisode[] = [];
  voices: SpeechSynthesisVoice[] = [];
  selectedVoiceName = '';
  soundtrackName = '';
  soundtrackUrl = '';
  soundtrackVolume = 0.18;

  private recognition?: BrowserSpeechRecognition;
  private deferredInstallPrompt?: BeforeInstallPromptEvent;
  private readonly onBeforeInstallPrompt = (event: Event): void => {
    event.preventDefault();
    this.deferredInstallPrompt = event as BeforeInstallPromptEvent;
    this.canInstallApp = true;
    this.changeDetector.markForCheck();
  };
  private readonly onAppInstalled = (): void => {
    this.deferredInstallPrompt = undefined;
    this.canInstallApp = false;
    this.changeDetector.markForCheck();
  };

  constructor(private readonly changeDetector: ChangeDetectorRef) {}

  ngOnInit(): void {
    window.addEventListener('beforeinstallprompt', this.onBeforeInstallPrompt);
    window.addEventListener('appinstalled', this.onAppInstalled);
    void this.loadStudio();
    this.loadVoices();
    if ('speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = () => this.loadVoices();
    }
  }

  ngOnDestroy(): void {
    window.removeEventListener('beforeinstallprompt', this.onBeforeInstallPrompt);
    window.removeEventListener('appinstalled', this.onAppInstalled);
    this.stopPlayback();
    this.recognition?.stop();
    if (this.soundtrackUrl) {
      URL.revokeObjectURL(this.soundtrackUrl);
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = null;
    }
  }

  async installApp(): Promise<void> {
    const prompt = this.deferredInstallPrompt;
    if (!prompt) {
      return;
    }

    this.deferredInstallPrompt = undefined;
    this.canInstallApp = false;
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === 'accepted') {
        this.notice = 'VoiceCast was installed on your device.';
      }
    } catch (error) {
      console.error('VoiceCast install prompt failed.', error);
      this.error = 'Could not open the install prompt. Try installing VoiceCast from your browser menu.';
    } finally {
      this.changeDetector.markForCheck();
    }
  }

  useSampleIdea(): void {
    this.idea = 'How taking a quiet walk after work helps me slow down, notice my neighborhood, and make room for a fresh perspective.';
    this.error = '';
  }

  newEpisode(): void {
    this.recognition?.stop();
    this.stopPlayback();
    this.idea = '';
    this.title = '';
    this.selectedTopic = '';
    this.relatedTopics = [];
    this.script = '';
    this.revisionInstruction = '';
    this.notice = '';
    this.error = '';
  }

  toggleIdeaRecording(): void {
    if (this.isListening) {
      this.recognition?.stop();
      return;
    }

    this.startRecognition(
      true,
      (transcript, isFinal) => {
        if (isFinal) {
          this.idea = `${this.idea.trim()} ${transcript}`.trim();
          this.interimTranscript = '';
        } else {
          this.interimTranscript = transcript;
        }
        this.changeDetector.markForCheck();
      },
      'idea'
    );
  }

  async generatePodcast(topic?: string): Promise<void> {
    const spokenIdea = this.idea.trim();
    if (!spokenIdea || this.isGenerating) {
      return;
    }

    if (topic) {
      this.selectedTopic = topic;
    }

    this.error = '';
    this.notice = '';
    this.isGenerating = true;
    try {
      let draft: PodcastDraft;
      if (this.localDemoMode) {
        draft = this.createLocalDemoDraft(spokenIdea, this.selectedTopic);
      } else {
        const response = await fetch(`${this.apiBaseUrl}/api/studio/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idea: spokenIdea,
            selectedTopic: this.selectedTopic || null,
            tone: this.tone,
            durationMinutes: this.durationMinutes
          })
        });

        if (!response.ok) {
          throw new Error(await this.readError(response));
        }

        draft = await response.json() as PodcastDraft;
      }

      this.title = draft.title;
      this.selectedTopic = draft.selectedTopic;
      this.relatedTopics = draft.relatedTopics;
      this.script = draft.script;
      this.demoMode = draft.demoMode;
      this.notice = this.localDemoMode
        ? 'Local sample mode is active. Drafts are generated on this device and are not AI-generated.'
        : draft.demoMode
        ? `Sample mode is active. Set AI:ApiKey in the backend environment to generate real AI drafts.${this.persistentStorage ? '' : ' Episodes are stored in memory until the API restarts.'}`
        : 'Draft created. Review and edit it before listening or saving.';
      setTimeout(() => document.getElementById('episode-studio')?.scrollIntoView({ behavior: 'smooth' }));
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Could not create the podcast draft.';
    } finally {
      this.isGenerating = false;
      this.changeDetector.markForCheck();
    }
  }

  async reviseScript(): Promise<void> {
    const instruction = this.revisionInstruction.trim();
    if (!instruction || !this.script.trim() || this.isRevising) {
      return;
    }

    this.error = '';
    this.notice = '';
    this.isRevising = true;
    try {
      let result: { script: string; demoMode: boolean };
      if (this.localDemoMode) {
        result = { script: this.reviseLocalDemoScript(this.script, instruction), demoMode: true };
      } else {
        const response = await fetch(`${this.apiBaseUrl}/api/studio/revise`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ script: this.script, instruction })
        });

        if (!response.ok) {
          throw new Error(await this.readError(response));
        }

        result = await response.json() as { script: string; demoMode: boolean };
      }

      this.script = result.script;
      this.demoMode = result.demoMode;
      this.revisionInstruction = '';
      this.notice = this.localDemoMode
        ? 'A simple sample edit was applied on this device. Configure an AI backend for natural-language revisions.'
        : result.demoMode
        ? 'The sample editor applied a simple edit. Configure an AI provider for natural-language revisions.'
        : 'Your requested edit is ready. Listen again or make another change.';
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Could not revise the script.';
    } finally {
      this.isRevising = false;
      this.changeDetector.markForCheck();
    }
  }

  talkToEdit(): void {
    if (this.isListeningForEdit) {
      this.recognition?.stop();
      return;
    }

    let editSubmitted = false;
    this.startRecognition(
      false,
      (transcript, isFinal) => {
        this.revisionInstruction = transcript;
        if (isFinal && transcript.trim() && !editSubmitted) {
          editSubmitted = true;
          void this.reviseScript();
        }
        this.changeDetector.markForCheck();
      },
      'edit'
    );
  }

  togglePlayback(): void {
    if (this.isPlaying) {
      this.stopPlayback();
      return;
    }
    if (!this.script.trim() || !('speechSynthesis' in window)) {
      this.error = 'Speech playback is not available in this browser.';
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(this.script);
    utterance.rate = 0.94;
    utterance.pitch = 1;
    utterance.onend = () => this.stopPlayback();
    utterance.onerror = () => {
      this.error = 'The browser could not play this voice preview.';
      this.stopPlayback();
    };

    const voice = this.voices.find(item => item.name === this.selectedVoiceName);
    if (voice) {
      utterance.voice = voice;
    }

    this.isPlaying = true;
    this.error = '';
    const player = this.soundtrackElement?.nativeElement;
    if (player && this.soundtrackUrl) {
      player.currentTime = 0;
      player.volume = this.soundtrackVolume;
      void player.play().catch(() => {
        this.error = 'The soundtrack could not be played. Try selecting the audio file again.';
        this.changeDetector.markForCheck();
      });
    }

    window.speechSynthesis.speak(utterance);
  }

  onSoundtrackSelected(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    if (!file.type.startsWith('audio/')) {
      this.error = 'Choose an audio file for your soundtrack.';
      input.value = '';
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      this.error = 'Keep the soundtrack under 15 MB for this preview.';
      input.value = '';
      return;
    }

    if (this.soundtrackUrl) {
      URL.revokeObjectURL(this.soundtrackUrl);
    }
    this.soundtrackUrl = URL.createObjectURL(file);
    this.soundtrackName = file.name;
    this.error = '';
    this.notice = 'Your soundtrack stays in this browser and is only used during playback.';
  }

  setSoundtrackVolume(value: string): void {
    this.soundtrackVolume = Number(value);
    const player = this.soundtrackElement?.nativeElement;
    if (player) {
      player.volume = this.soundtrackVolume;
    }
  }

  async saveEpisode(): Promise<void> {
    if (!this.script.trim() || !this.title.trim() || this.isSaving) {
      return;
    }

    this.error = '';
    this.notice = '';
    this.isSaving = true;
    try {
      if (this.localDemoMode) {
        const episode: PodcastEpisode = {
          id: crypto.randomUUID(),
          idea: this.idea.trim(),
          title: this.title.trim(),
          selectedTopic: this.selectedTopic,
          relatedTopics: [...this.relatedTopics],
          script: this.script,
          tone: this.tone,
          durationMinutes: this.durationMinutes,
          demoMode: true,
          createdAt: new Date().toISOString()
        };
        this.episodes = [episode, ...this.episodes];
        if (this.persistLocalEpisodes()) {
          this.notice = 'Episode saved on this device in this browser.';
        }
        return;
      }

      const response = await fetch(`${this.apiBaseUrl}/api/episodes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idea: this.idea.trim(),
          title: this.title.trim(),
          selectedTopic: this.selectedTopic,
          relatedTopics: this.relatedTopics,
          script: this.script,
          tone: this.tone,
          durationMinutes: this.durationMinutes
        })
      });

      if (!response.ok) {
        throw new Error(await this.readError(response));
      }

      await this.loadEpisodes();
      this.notice = this.persistentStorage
        ? 'Episode saved to your PostgreSQL library.'
        : 'Episode saved in this API session. Configure PostgreSQL to keep it after a restart.';
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Could not save this episode.';
    } finally {
      this.isSaving = false;
      this.changeDetector.markForCheck();
    }
  }

  openEpisode(episode: PodcastEpisode): void {
    this.idea = episode.idea;
    this.title = episode.title;
    this.selectedTopic = episode.selectedTopic;
    this.relatedTopics = episode.relatedTopics;
    this.script = episode.script;
    this.tone = episode.tone;
    this.durationMinutes = episode.durationMinutes;
    this.notice = `Opened “${episode.title}”.`;
    this.error = '';
    setTimeout(() => document.getElementById('episode-studio')?.scrollIntoView({ behavior: 'smooth' }));
  }

  async deleteEpisode(event: Event, episode: PodcastEpisode): Promise<void> {
    event.stopPropagation();
    if (!window.confirm(`Delete “${episode.title}” from this local library?`)) {
      return;
    }

    try {
      if (this.localDemoMode) {
        this.episodes = this.episodes.filter(item => item.id !== episode.id);
        if (this.persistLocalEpisodes()) {
          this.notice = 'Episode deleted from this device.';
        }
        return;
      }

      const response = await fetch(`${this.apiBaseUrl}/api/episodes/${episode.id}`, { method: 'DELETE' });
      if (!response.ok && response.status !== 404) {
        throw new Error(await this.readError(response));
      }
      this.episodes = this.episodes.filter(item => item.id !== episode.id);
      this.notice = 'Episode deleted from your library.';
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Could not delete the episode.';
    }
  }

  downloadScript(): void {
    const file = new Blob([`${this.title}\n\n${this.script}`], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${this.title.trim().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'voicecast-script'}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  }

  private startRecognition(
    continuous: boolean,
    onTranscript: (transcript: string, isFinal: boolean) => void,
    mode: 'idea' | 'edit'
  ): void {
    const speechWindow = window as SpeechRecognitionWindow;
    const SpeechRecognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      this.error = 'Voice input is not supported here. Try Chrome or Edge, or type your idea instead.';
      return;
    }

    this.error = '';
    const recognition = new SpeechRecognition();
    recognition.lang = navigator.language || 'en-US';
    recognition.continuous = continuous;
    recognition.interimResults = true;
    recognition.onresult = event => {
      let finalTranscript = '';
      let interim = '';
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (result.isFinal) {
          finalTranscript += `${result[0].transcript} `;
        } else {
          interim += `${result[0].transcript} `;
        }
      }
      if (finalTranscript.trim()) {
        onTranscript(finalTranscript.trim(), true);
      }
      if (interim.trim()) {
        onTranscript(interim.trim(), false);
      }
    };
    recognition.onerror = () => {
      this.error = 'Microphone input stopped. Check browser microphone permission and try again.';
      this.isListening = false;
      this.isListeningForEdit = false;
      this.changeDetector.markForCheck();
    };
    recognition.onend = () => {
      if (this.recognition === recognition) {
        this.recognition = undefined;
      }
      this.isListening = false;
      this.isListeningForEdit = false;
      this.changeDetector.markForCheck();
    };

    this.recognition?.stop();
    this.recognition = recognition;
    this.isListening = mode === 'idea';
    this.isListeningForEdit = mode === 'edit';
    recognition.start();
  }

  private async loadStudio(): Promise<void> {
    try {
      if (this.localDemoMode) {
        this.demoMode = true;
        this.persistentStorage = false;
        this.studioReady = true;
        this.episodes = this.readLocalEpisodes();
        this.notice = 'Local sample mode is active. Saved episodes stay in this browser on this device.';
        return;
      }

      const response = await fetch(`${this.apiBaseUrl}/api/studio/status`);
      if (!response.ok) {
        throw new Error(await this.readError(response));
      }
      const status = await response.json() as StudioStatus;
      this.demoMode = status.demoMode;
      this.persistentStorage = status.persistentStorage;
      this.studioReady = true;
      await this.loadEpisodes();
    } catch (error) {
      this.error = error instanceof Error
        ? error.message
        : 'Could not connect to VoiceCast. Start the API and PostgreSQL, then reload.';
    } finally {
      this.changeDetector.markForCheck();
    }
  }

  private async loadEpisodes(): Promise<void> {
    const response = await fetch(`${this.apiBaseUrl}/api/episodes`);
    if (!response.ok) {
      throw new Error(await this.readError(response));
    }
    this.episodes = await response.json() as PodcastEpisode[];
  }

  private createLocalDemoDraft(idea: string, selectedTopic: string): PodcastDraft {
    const trimmedIdea = idea.trim();
    const punctuationIndex = trimmedIdea.search(/[.!?]/);
    let topic = selectedTopic.trim()
      || (punctuationIndex > 0 && punctuationIndex < 100
        ? trimmedIdea.slice(0, punctuationIndex)
        : trimmedIdea.slice(0, 90));
    topic = topic.slice(0, 90).trimEnd();

    return {
      title: `A fresh take on ${topic}`,
      selectedTopic: topic,
      relatedTopics: [
        `A personal perspective on ${topic}`,
        `Small changes connected to ${topic}`,
        `Questions worth exploring about ${topic}`
      ],
      script: `[Opening]
Welcome to VoiceCast. Today, we're exploring ${topic}.

[The idea]
This episode starts with something you brought into the conversation: ${trimmedIdea}
Rather than treating one experience as a universal answer, let's stay curious about what it can mean to different people.

[A few angles]
One angle is the personal perspective: what does this topic look like in an ordinary day?
Another is the small changes connected to it. Tiny experiments can be easier to reflect on than sweeping promises.
And there are questions worth exploring: what feels helpful, what might be different for someone else, and what would you like to learn next?

[Closing]
Keep the part that resonates and leave the rest. Thanks for listening to VoiceCast. We'll pick up another idea next time.`,
      demoMode: true
    };
  }

  private reviseLocalDemoScript(script: string, instruction: string): string {
    if (/short|brief/i.test(instruction)) {
      const words = script.split(/\s+/).filter(Boolean);
      return words.slice(0, Math.max(35, Math.floor(words.length * 2 / 3))).join(' ');
    }

    if (/intro|opening/i.test(instruction)) {
      return `[New opening]\nLet's begin with a question: what does this idea look like in your everyday life?\n\n${script}`;
    }

    return `${script.trim()}\n\n[Demo edit]\nRequested change: ${instruction.trim()}\nConnect an AI provider to apply natural-language edits to the script.`;
  }

  private readLocalEpisodes(): PodcastEpisode[] {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem('voicecast-demo-episodes') ?? '[]');
      return Array.isArray(stored) ? stored.filter(this.isPodcastEpisode) : [];
    } catch (error) {
      console.error('Could not read local demo episodes.', error);
      this.error = 'Saved demo episodes could not be loaded from this browser.';
      return [];
    }
  }

  private persistLocalEpisodes(): boolean {
    try {
      localStorage.setItem('voicecast-demo-episodes', JSON.stringify(this.episodes));
      return true;
    } catch (error) {
      console.error('Could not save local demo episodes.', error);
      this.error = 'Could not save episodes in this browser. Check available device storage.';
      return false;
    }
  }

  private isPodcastEpisode(value: unknown): value is PodcastEpisode {
    if (typeof value !== 'object' || value === null) {
      return false;
    }

    const episode = value as Record<string, unknown>;
    return typeof episode['id'] === 'string'
      && typeof episode['idea'] === 'string'
      && typeof episode['title'] === 'string'
      && typeof episode['selectedTopic'] === 'string'
      && Array.isArray(episode['relatedTopics'])
      && episode['relatedTopics'].every(topic => typeof topic === 'string')
      && typeof episode['script'] === 'string'
      && typeof episode['tone'] === 'string'
      && typeof episode['durationMinutes'] === 'number'
      && typeof episode['demoMode'] === 'boolean'
      && typeof episode['createdAt'] === 'string';
  }

  private loadVoices(): void {
    if (!('speechSynthesis' in window)) {
      return;
    }
    this.voices = window.speechSynthesis.getVoices();
    if (!this.selectedVoiceName) {
      this.selectedVoiceName = this.voices.find(voice => voice.lang.startsWith('en'))?.name ?? '';
    }
    this.changeDetector.markForCheck();
  }

  private stopPlayback(): void {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    const player = this.soundtrackElement?.nativeElement;
    if (player) {
      player.pause();
      player.currentTime = 0;
    }
    this.isPlaying = false;
    this.changeDetector.markForCheck();
  }

  private async readError(response: Response): Promise<string> {
    const problem = await response.json() as { error?: string; detail?: string };
    return problem.error ?? problem.detail ?? `Request failed with status ${response.status}.`;
  }
}
