import { Scene } from "phaser";
import { Player } from "../player";
import { mqttService, mqttClientId, topicGame } from "../mqttService";

interface RemotePlayer {
  id: string;
  sprite: Phaser.GameObjects.Sprite;
  lastSeen: number;
  personagem: string;
}

export class Inicial extends Scene {
  private bg1!: Phaser.GameObjects.TileSprite;
  private bg2!: Phaser.GameObjects.TileSprite;
  private bg3!: Phaser.GameObjects.TileSprite;
  private bg4!: Phaser.GameObjects.TileSprite;

  private player!: Player;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private remotePlayers: RemotePlayer[] = [];

  private room!: string;
  private personagem!: string;

  constructor() {
    super("Inicial");
  }

  init(data: { room: string; personagem: string; allPlayers: Record<string, string> }) {
    this.room = data.room;
    this.personagem = data.personagem ?? "mago";
  }

  create() {
    const map = this.make.tilemap({ key: "map" });
    const { width, height } = this.scale;
    const topic = topicGame(this.room);

    // backgrounds (nuvens)
    this.bg1 = this.add.tileSprite(0, 0, width, height, "clouds1").setOrigin(0, 0).setScrollFactor(0);
    this.bg2 = this.add.tileSprite(0, 0, width, height, "clouds2").setOrigin(0, 0).setScrollFactor(0);
    this.bg3 = this.add.tileSprite(0, 0, width, height, "clouds3").setOrigin(0, 0).setScrollFactor(0);
    this.bg4 = this.add.tileSprite(0, 0, width, height, "clouds4").setOrigin(0, 0).setScrollFactor(0);

    // tilesets
    const exteriorTiles = map.addTilesetImage("exterior", "exterior");
    const casteloTiles  = map.addTilesetImage("Castelo-interior", "Castelo-interior");

    if (!exteriorTiles || !casteloTiles) { console.error("Tileset não carregou!"); return; }

    const allTilesets = [exteriorTiles, casteloTiles];

    const chaoLayer                     = map.createLayer("Chão/Base", allTilesets);
    const decoracaoLayer                = map.createLayer("Decoração", allTilesets);
    const objetosLayer                  = map.createLayer("Objetos", allTilesets);
    const paredesLayer                  = map.createLayer("Paredes", allTilesets);
    const paredesParaCompletarLayer     = map.createLayer("ParedesParaCompletar", allTilesets);
    const bgObjectsLayer                = map.createLayer("BackgroundObjects", allTilesets);
    const foregroundLayer               = map.createLayer("Foreground", allTilesets);
    const foregroundSoquemaispracimaLayer = map.createLayer("ForegroundSoquemaispracima", allTilesets);

    if (!chaoLayer || !paredesLayer) { console.error("Layers não carregaram!"); return; }

    chaoLayer.setDepth(0);
    decoracaoLayer?.setDepth(1);
    objetosLayer?.setDepth(2);
    bgObjectsLayer?.setDepth(2);
    paredesLayer.setDepth(2);
    paredesParaCompletarLayer?.setDepth(2);
    foregroundLayer?.setDepth(4);
    foregroundSoquemaispracimaLayer?.setDepth(5);

    chaoLayer.setCollisionByProperty({ colisao: true });
    decoracaoLayer?.setCollisionByProperty({ colisao: true });
    objetosLayer?.setCollisionByProperty({ colisao: true });
    bgObjectsLayer?.setCollisionByProperty({ colisao: true });
    paredesLayer.setCollisionByProperty({ colisao: true });
    paredesParaCompletarLayer?.setCollisionByProperty({ colisao: true });
    foregroundSoquemaispracimaLayer?.setCollisionByProperty({ colisao: true });

    const spawnPoint = map.findObject("Spawn", (obj) => obj.name === "start");
    if (!spawnPoint?.x || !spawnPoint?.y) { console.error("Spawn não encontrado!"); return; }

    // Player com personagem escolhido
    this.player = new Player(this, spawnPoint.x, spawnPoint.y, this.personagem, this.room);

    this.physics.add.collider(this.player, chaoLayer);
    this.physics.add.collider(this.player, paredesLayer);
    if (paredesParaCompletarLayer) this.physics.add.collider(this.player, paredesParaCompletarLayer);
    if (objetosLayer)              this.physics.add.collider(this.player, objetosLayer);
    if (bgObjectsLayer)            this.physics.add.collider(this.player, bgObjectsLayer);
    if (foregroundSoquemaispracimaLayer) this.physics.add.collider(this.player, foregroundSoquemaispracimaLayer);

    this.cameras.main.startFollow(this.player, true, 0.1, 0.1);
    this.cameras.main.setZoom(5);
    this.cameras.main.fadeIn(1000, 0, 0, 0);

    this.cursors = this.input.keyboard!.createCursorKeys();

    // HUD: sala atual
    this.add.text(8, 8, `Sala: ${this.room}  •  Personagem: ${this.personagem}`, {
      fontSize: "10px",
      color: "#aaa",
      fontFamily: "monospace",
      backgroundColor: "#00000088",
      padding: { x: 4, y: 2 },
    }).setScrollFactor(0).setDepth(100);

    // ── MQTT ──────────────────────────────────────────────────────────────────
    const subscribe = () => mqttService.subscribe(topic);
    if (mqttService.connected) subscribe();
    else mqttService.once("connect", subscribe);

    const scaleByPersonagem = 0.3;

    const messageHandler = (topic_: string, message: Buffer) => {
      if (topic_ !== topic) return;
      let data: any;
      try { data = JSON.parse(message.toString()); } catch { return; }
      if (data.type !== "player-move") return;
      if (!data.player || data.player.id === mqttClientId) return;

      const now = Date.now();
      const idx = this.remotePlayers.findIndex((rp) => rp.id === data.player.id);

      if (idx === -1) {
        const sprite = this.add
          .sprite(data.player.x, data.player.y, data.player.texture, data.player.frame)
          .setScale(scaleByPersonagem)
          .setOrigin(0.5, 1)
          .setDepth(3);
        sprite.flipX = data.player.flip?.x ?? false;
        sprite.flipY = data.player.flip?.y ?? false;
        if (data.player.animation && this.anims.exists(data.player.animation))
          sprite.anims.play(data.player.animation, true);
        this.remotePlayers.push({ id: data.player.id, sprite, lastSeen: now, personagem: data.player.personagem });
      } else {
        const rp = this.remotePlayers[idx];
        rp.lastSeen = now;
        rp.sprite.setTexture(data.player.texture, data.player.frame);
        rp.sprite.setPosition(data.player.x, data.player.y);
        rp.sprite.flipX = data.player.flip?.x ?? false;
        rp.sprite.flipY = data.player.flip?.y ?? false;
        if (data.player.animation && this.anims.exists(data.player.animation))
          rp.sprite.anims.play(data.player.animation, true);
      }
    };

    mqttService.on("message", messageHandler);

    // Remove jogadores inativos
    this.time.addEvent({
      delay: 2000,
      loop: true,
      callback: () => {
        const now = Date.now();
        this.remotePlayers = this.remotePlayers.filter((rp) => {
          if (now - rp.lastSeen > 5000) { rp.sprite.destroy(); return false; }
          return true;
        });
      },
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      mqttService.off("message", messageHandler);
      mqttService.unsubscribe(topic);
      this.remotePlayers.forEach((rp) => rp.sprite.destroy());
      this.remotePlayers = [];
    });
  }

  update() {
    if (this.player) this.player.update(this.cursors);
    this.bg1.tilePositionX += 0.05;
    this.bg2.tilePositionX += 0.1;
    this.bg3.tilePositionX += 0.2;
    this.bg4.tilePositionX += 0.3;
  }
}
