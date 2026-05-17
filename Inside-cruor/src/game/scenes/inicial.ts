import { Scene } from "phaser";
import { Player } from "../player";
import { mqttService, mqttTopic, mqttClientId } from "../mqttService";

interface RemotePlayer {
  id: string;
  sprite: Phaser.GameObjects.Sprite;
  lastSeen: number;
}

export class Inicial extends Scene {
  private bg1!: Phaser.GameObjects.TileSprite;
  private bg2!: Phaser.GameObjects.TileSprite;
  private bg3!: Phaser.GameObjects.TileSprite;
  private bg4!: Phaser.GameObjects.TileSprite;

  private player!: Player;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;

  private remotePlayers: RemotePlayer[] = [];
  private remotePlayerTimeout: number = 5000; // remove jogador inativo após 5s

  constructor() {
    super("Inicial");
  }

  create() {
    const map = this.make.tilemap({ key: "map" });
    const { width, height } = this.scale;

    // backgrounds (nuvens)
    this.bg1 = this.add.tileSprite(0, 0, width, height, "clouds1").setOrigin(0, 0).setScrollFactor(0);
    this.bg2 = this.add.tileSprite(0, 0, width, height, "clouds2").setOrigin(0, 0).setScrollFactor(0);
    this.bg3 = this.add.tileSprite(0, 0, width, height, "clouds3").setOrigin(0, 0).setScrollFactor(0);
    this.bg4 = this.add.tileSprite(0, 0, width, height, "clouds4").setOrigin(0, 0).setScrollFactor(0);

    // tilesets
    const exteriorTiles = map.addTilesetImage("exterior", "exterior");
    const casteloTiles = map.addTilesetImage("Castelo-interior", "Castelo-interior");

    if (!exteriorTiles || !casteloTiles) {
      console.error("Tileset não carregou!");
      return;
    }

    const allTilesets = [exteriorTiles, casteloTiles];

    // layers
    const chaoLayer = map.createLayer("Chão/Base", allTilesets);
    const decoracaoLayer = map.createLayer("Decoração", allTilesets);
    const objetosLayer = map.createLayer("Objetos", allTilesets);
    const paredesLayer = map.createLayer("Paredes", allTilesets);
    const paredesParaCompletarLayer = map.createLayer("ParedesParaCompletar", allTilesets);
    const bgObjectsLayer = map.createLayer("BackgroundObjects", allTilesets);
    const foregroundLayer = map.createLayer("Foreground", allTilesets);
    const foregroundSoquemaispracimaLayer = map.createLayer("ForegroundSoquemaispracima", allTilesets);

    if (!chaoLayer || !paredesLayer) {
      console.error("Layers não carregaram! Verifique os acentos.");
      return;
    }

    // ordem de profundidade (Z-INDEX)
    chaoLayer.setDepth(0);
    decoracaoLayer?.setDepth(1);
    objetosLayer?.setDepth(2);
    bgObjectsLayer?.setDepth(2);
    paredesLayer.setDepth(2);
    paredesParaCompletarLayer?.setDepth(2);
    foregroundLayer?.setDepth(4);
    foregroundSoquemaispracimaLayer?.setDepth(5);

    // colisões por propriedade
    chaoLayer.setCollisionByProperty({ colisao: true });
    decoracaoLayer?.setCollisionByProperty({ colisao: true });
    objetosLayer?.setCollisionByProperty({ colisao: true });
    bgObjectsLayer?.setCollisionByProperty({ colisao: true });
    paredesLayer.setCollisionByProperty({ colisao: true });
    paredesParaCompletarLayer?.setCollisionByProperty({ colisao: true });
    foregroundSoquemaispracimaLayer?.setCollisionByProperty({ colisao: true });

    // spawn do jogador
    const spawnPoint = map.findObject("Spawn", (obj) => obj.name === "start");

    if (!spawnPoint || spawnPoint.x === undefined || spawnPoint.y === undefined) {
      console.error("Spawn point não encontrado!");
      return;
    }

    this.player = new Player(this, spawnPoint.x, spawnPoint.y);

    // colisões do jogador
    this.physics.add.collider(this.player, chaoLayer);
    this.physics.add.collider(this.player, paredesLayer);

    if (paredesParaCompletarLayer) {
      this.physics.add.collider(this.player, paredesParaCompletarLayer);
    }
    if (objetosLayer) {
      this.physics.add.collider(this.player, objetosLayer);
    }
    if (bgObjectsLayer) {
      this.physics.add.collider(this.player, bgObjectsLayer);
    }
    if (foregroundSoquemaispracimaLayer) {
      this.physics.add.collider(this.player, foregroundSoquemaispracimaLayer);
    }

    // câmera e controles
    this.cameras.main.startFollow(this.player, true, 0.1, 0.1);
    this.cameras.main.setZoom(5);
    this.cameras.main.fadeIn(1000, 0, 0, 0);

    this.cursors = this.input.keyboard!.createCursorKeys();

    // ── MQTT ──────────────────────────────────────────────────────────────────

    // Subscreve ao tópico da sala
    mqttService.subscribe(mqttTopic, () => {
      console.log(`[MQTT] ${mqttClientId} inscrito em ${mqttTopic}`);
    });

    // Handler de mensagens recebidas
    const messageHandler = (topic: string, message: Buffer) => {
      if (topic !== mqttTopic) return;

      let data: any;
      try {
        data = JSON.parse(message.toString());
      } catch {
        return;
      }

      // Ignora mensagens do próprio jogador
      if (!data.player || data.player.id === mqttClientId) return;

      const now = Date.now();
      const existsAt = this.remotePlayers.findIndex((rp) => rp.id === data.player.id);

      if (existsAt === -1) {
        // Novo jogador remoto: cria sprite com escala igual à do local
        const sprite = this.add
          .sprite(data.player.x, data.player.y, data.player.texture, data.player.frame)
          .setScale(0.3)
          .setOrigin(0.5, 1)
          .setDepth(3);

        sprite.flipX = data.player.flip?.x ?? false;
        sprite.flipY = data.player.flip?.y ?? false;

        if (data.player.animation) {
          // Garante que a animação existe antes de tocar
          if (this.anims.exists(data.player.animation)) {
            sprite.anims.play(data.player.animation, true);
          }
        }

        this.remotePlayers.push({ id: data.player.id, sprite, lastSeen: now });
        console.log(`[MQTT] Novo jogador remoto: ${data.player.id}`);
      } else {
        // Atualiza jogador remoto existente
        const rp = this.remotePlayers[existsAt];
        rp.lastSeen = now;
        rp.sprite.setTexture(data.player.texture, data.player.frame);
        rp.sprite.setPosition(data.player.x, data.player.y);
        rp.sprite.flipX = data.player.flip?.x ?? false;
        rp.sprite.flipY = data.player.flip?.y ?? false;

        if (data.player.animation && this.anims.exists(data.player.animation)) {
          rp.sprite.anims.play(data.player.animation, true);
        }
      }
    };

    mqttService.on("message", messageHandler);

    // Limpeza ao encerrar a cena
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      mqttService.off("message", messageHandler);
      mqttService.unsubscribe(mqttTopic);
      // Destrói todos os sprites remotos
      this.remotePlayers.forEach((rp) => rp.sprite.destroy());
      this.remotePlayers = [];
    });

    // Timer para remover jogadores inativos (desconectados)
    this.time.addEvent({
      delay: 2000,
      loop: true,
      callback: () => {
        const now = Date.now();
        this.remotePlayers = this.remotePlayers.filter((rp) => {
          if (now - rp.lastSeen > this.remotePlayerTimeout) {
            rp.sprite.destroy();
            console.log(`[MQTT] Jogador remoto removido (timeout): ${rp.id}`);
            return false;
          }
          return true;
        });
      },
    });
  }

  update() {
    // movimentação do jogador (MQTT publish está dentro de Player.update)
    if (this.player) {
      this.player.update(this.cursors);
    }

    // parallax das nuvens
    this.bg1.tilePositionX += 0.05;
    this.bg2.tilePositionX += 0.1;
    this.bg3.tilePositionX += 0.2;
    this.bg4.tilePositionX += 0.3;
  }
}
