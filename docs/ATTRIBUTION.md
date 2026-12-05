# Third-party assets

The sticker artwork in `sticker-artwork/` is not all drawn by this project.
This file records where the downloaded ones came from and under which terms.
The booth itself no longer ships stickers - see `sticker-artwork/README.md`.

## Fonts (assets/fonts/)

The booth UI self-hosts its Thai/Latin typefaces so no font is ever loaded
from a third party. They are used unmodified:

- **Garet** (Book, Heavy) - Latin UI/display font (primary). Free for commercial use; Spacetype/Type Forward EULA, see `assets/fonts/garet-eula.pdf`. Book and Heavy weights.
- **Athiti** - Thai UI font (primary). Source: Google Fonts (OFL). SIL OFL 1.1.
- **Anuphan** - Thai and Latin fallback (font stack). Source: Cadson Demak (Google Fonts). SIL OFL 1.1.
- **Prompt** - Thai and Latin fallback (font stack). Source: Cadson Demak (Google Fonts). SIL OFL 1.1.
- **Kanit** - Thai and Latin fallback (font stack). Source: Cadson Demak (Google Fonts). SIL OFL 1.1.
- **Noto Sans Thai** - Thai sans (fallback in the font stack). Source: Google (Noto fonts). SIL OFL 1.1.
- Retrieved by: `node scripts/fetch-fonts.mjs`
- OFL licence: https://openfontlicense.org

## Twemoji (stickers/twemoji-*.svg)

- Source: https://github.com/jdecked/twemoji (release 15.1.0)
- Licence: CC-BY 4.0 - https://creativecommons.org/licenses/by/4.0/
- Copyright: Twitter, Inc. and other contributors
- Retrieved by: `node scripts/fetch_stickers.mjs`

473 files. The names and filename slugs come from the Unicode
CLDR dataset via [`unicode-emoji-json`](https://cdn.jsdelivr.net/npm/unicode-emoji-json@0.9.0/data-by-emoji.json) (MIT);
no artwork is taken from that project, only the labels.

| File | Sticker |
| --- | --- |
| `sticker-artwork/stickers/twemoji-admission-tickets.svg` | Admission Tickets |
| `sticker-artwork/stickers/twemoji-airplane.svg` | Airplane |
| `sticker-artwork/stickers/twemoji-american-football.svg` | American Football |
| `sticker-artwork/stickers/twemoji-anger-symbol.svg` | Anger Symbol |
| `sticker-artwork/stickers/twemoji-angry-face-with-horns.svg` | Angry Face With Horns |
| `sticker-artwork/stickers/twemoji-ant.svg` | Ant |
| `sticker-artwork/stickers/twemoji-astonished-face.svg` | Astonished Face |
| `sticker-artwork/stickers/twemoji-automobile.svg` | Automobile |
| `sticker-artwork/stickers/twemoji-baby-chick.svg` | Baby Chick |
| `sticker-artwork/stickers/twemoji-backhand-index-pointing-left.svg` | Backhand Index Pointing Left |
| `sticker-artwork/stickers/twemoji-backhand-index-pointing-right.svg` | Backhand Index Pointing Right |
| `sticker-artwork/stickers/twemoji-backpack.svg` | Backpack |
| `sticker-artwork/stickers/twemoji-badger.svg` | Badger |
| `sticker-artwork/stickers/twemoji-balloon.svg` | Balloon |
| `sticker-artwork/stickers/twemoji-banana.svg` | Banana |
| `sticker-artwork/stickers/twemoji-basketball.svg` | Basketball |
| `sticker-artwork/stickers/twemoji-bat.svg` | Bat |
| `sticker-artwork/stickers/twemoji-battery.svg` | Battery |
| `sticker-artwork/stickers/twemoji-beach-with-umbrella.svg` | Beach With Umbrella |
| `sticker-artwork/stickers/twemoji-beaming-face-with-smiling-eyes.svg` | Beaming Face With Smiling Eyes |
| `sticker-artwork/stickers/twemoji-bear.svg` | Bear |
| `sticker-artwork/stickers/twemoji-beating-heart.svg` | Beating Heart |
| `sticker-artwork/stickers/twemoji-beaver.svg` | Beaver |
| `sticker-artwork/stickers/twemoji-beer-mug.svg` | Beer Mug |
| `sticker-artwork/stickers/twemoji-beverage-box.svg` | Beverage Box |
| `sticker-artwork/stickers/twemoji-bicycle.svg` | Bicycle |
| `sticker-artwork/stickers/twemoji-bird.svg` | Bird |
| `sticker-artwork/stickers/twemoji-birthday-cake.svg` | Birthday Cake |
| `sticker-artwork/stickers/twemoji-bison.svg` | Bison |
| `sticker-artwork/stickers/twemoji-black-heart.svg` | Black Heart |
| `sticker-artwork/stickers/twemoji-blossom.svg` | Blossom |
| `sticker-artwork/stickers/twemoji-blowfish.svg` | Blowfish |
| `sticker-artwork/stickers/twemoji-blueberries.svg` | Blueberries |
| `sticker-artwork/stickers/twemoji-blue-book.svg` | Blue Book |
| `sticker-artwork/stickers/twemoji-blue-heart.svg` | Blue Heart |
| `sticker-artwork/stickers/twemoji-boar.svg` | Boar |
| `sticker-artwork/stickers/twemoji-bomb.svg` | Bomb |
| `sticker-artwork/stickers/twemoji-books.svg` | Books |
| `sticker-artwork/stickers/twemoji-bottle-with-popping-cork.svg` | Bottle With Popping Cork |
| `sticker-artwork/stickers/twemoji-bouquet.svg` | Bouquet |
| `sticker-artwork/stickers/twemoji-bowling.svg` | Bowling |
| `sticker-artwork/stickers/twemoji-brain.svg` | Brain |
| `sticker-artwork/stickers/twemoji-bread.svg` | Bread |
| `sticker-artwork/stickers/twemoji-broken-heart.svg` | Broken Heart |
| `sticker-artwork/stickers/twemoji-brown-heart.svg` | Brown Heart |
| `sticker-artwork/stickers/twemoji-bubble-tea.svg` | Bubble Tea |
| `sticker-artwork/stickers/twemoji-bug.svg` | Bug |
| `sticker-artwork/stickers/twemoji-bullseye.svg` | Bullseye |
| `sticker-artwork/stickers/twemoji-burrito.svg` | Burrito |
| `sticker-artwork/stickers/twemoji-bus.svg` | Bus |
| `sticker-artwork/stickers/twemoji-butterfly.svg` | Butterfly |
| `sticker-artwork/stickers/twemoji-cactus.svg` | Cactus |
| `sticker-artwork/stickers/twemoji-call-me-hand.svg` | Call Me Hand |
| `sticker-artwork/stickers/twemoji-camel.svg` | Camel |
| `sticker-artwork/stickers/twemoji-camera.svg` | Camera |
| `sticker-artwork/stickers/twemoji-camera-with-flash.svg` | Camera With Flash |
| `sticker-artwork/stickers/twemoji-camping.svg` | Camping |
| `sticker-artwork/stickers/twemoji-candy.svg` | Candy |
| `sticker-artwork/stickers/twemoji-carp-streamer.svg` | Carp Streamer |
| `sticker-artwork/stickers/twemoji-carrot.svg` | Carrot |
| `sticker-artwork/stickers/twemoji-castle.svg` | Castle |
| `sticker-artwork/stickers/twemoji-cat-face.svg` | Cat Face |
| `sticker-artwork/stickers/twemoji-cat.svg` | Cat |
| `sticker-artwork/stickers/twemoji-cheese-wedge.svg` | Cheese Wedge |
| `sticker-artwork/stickers/twemoji-chequered-flag.svg` | Chequered Flag |
| `sticker-artwork/stickers/twemoji-cherries.svg` | Cherries |
| `sticker-artwork/stickers/twemoji-cherry-blossom.svg` | Cherry Blossom |
| `sticker-artwork/stickers/twemoji-chestnut.svg` | Chestnut |
| `sticker-artwork/stickers/twemoji-chicken.svg` | Chicken |
| `sticker-artwork/stickers/twemoji-chocolate-bar.svg` | Chocolate Bar |
| `sticker-artwork/stickers/twemoji-christmas-tree.svg` | Christmas Tree |
| `sticker-artwork/stickers/twemoji-circus-tent.svg` | Circus Tent |
| `sticker-artwork/stickers/twemoji-cityscape.svg` | Cityscape |
| `sticker-artwork/stickers/twemoji-clapper-board.svg` | Clapper Board |
| `sticker-artwork/stickers/twemoji-clapping-hands.svg` | Clapping Hands |
| `sticker-artwork/stickers/twemoji-classical-building.svg` | Classical Building |
| `sticker-artwork/stickers/twemoji-clinking-beer-mugs.svg` | Clinking Beer Mugs |
| `sticker-artwork/stickers/twemoji-clinking-glasses.svg` | Clinking Glasses |
| `sticker-artwork/stickers/twemoji-clipboard.svg` | Clipboard |
| `sticker-artwork/stickers/twemoji-closed-mailbox-with-lowered-flag.svg` | Closed Mailbox With Lowered Flag |
| `sticker-artwork/stickers/twemoji-closed-mailbox-with-raised-flag.svg` | Closed Mailbox With Raised Flag |
| `sticker-artwork/stickers/twemoji-cloud.svg` | Cloud |
| `sticker-artwork/stickers/twemoji-cloud-with-lightning.svg` | Cloud With Lightning |
| `sticker-artwork/stickers/twemoji-cloud-with-rain.svg` | Cloud With Rain |
| `sticker-artwork/stickers/twemoji-cloud-with-snow.svg` | Cloud With Snow |
| `sticker-artwork/stickers/twemoji-clown-face.svg` | Clown Face |
| `sticker-artwork/stickers/twemoji-coat.svg` | Coat |
| `sticker-artwork/stickers/twemoji-collision.svg` | Collision |
| `sticker-artwork/stickers/twemoji-computer-disk.svg` | Computer Disk |
| `sticker-artwork/stickers/twemoji-computer-mouse.svg` | Computer Mouse |
| `sticker-artwork/stickers/twemoji-confetti-ball.svg` | Confetti Ball |
| `sticker-artwork/stickers/twemoji-confused-face.svg` | Confused Face |
| `sticker-artwork/stickers/twemoji-control-knobs.svg` | Control Knobs |
| `sticker-artwork/stickers/twemoji-cooked-rice.svg` | Cooked Rice |
| `sticker-artwork/stickers/twemoji-cookie.svg` | Cookie |
| `sticker-artwork/stickers/twemoji-cooking.svg` | Cooking |
| `sticker-artwork/stickers/twemoji-couch-and-lamp.svg` | Couch And Lamp |
| `sticker-artwork/stickers/twemoji-couple-with-heart.svg` | Couple With Heart |
| `sticker-artwork/stickers/twemoji-cowboy-hat-face.svg` | Cowboy Hat Face |
| `sticker-artwork/stickers/twemoji-cow-face.svg` | Cow Face |
| `sticker-artwork/stickers/twemoji-cow.svg` | Cow |
| `sticker-artwork/stickers/twemoji-crab.svg` | Crab |
| `sticker-artwork/stickers/twemoji-crescent-moon.svg` | Crescent Moon |
| `sticker-artwork/stickers/twemoji-cricket-game.svg` | Cricket Game |
| `sticker-artwork/stickers/twemoji-crocodile.svg` | Crocodile |
| `sticker-artwork/stickers/twemoji-crossed-fingers.svg` | Crossed Fingers |
| `sticker-artwork/stickers/twemoji-crown.svg` | Crown |
| `sticker-artwork/stickers/twemoji-crystal-ball.svg` | Crystal Ball |
| `sticker-artwork/stickers/twemoji-cucumber.svg` | Cucumber |
| `sticker-artwork/stickers/twemoji-cupcake.svg` | Cupcake |
| `sticker-artwork/stickers/twemoji-cup-with-straw.svg` | Cup With Straw |
| `sticker-artwork/stickers/twemoji-curry-rice.svg` | Curry Rice |
| `sticker-artwork/stickers/twemoji-cyclone.svg` | Cyclone |
| `sticker-artwork/stickers/twemoji-dashing-away.svg` | Dashing Away |
| `sticker-artwork/stickers/twemoji-deciduous-tree.svg` | Deciduous Tree |
| `sticker-artwork/stickers/twemoji-desert-island.svg` | Desert Island |
| `sticker-artwork/stickers/twemoji-desert.svg` | Desert |
| `sticker-artwork/stickers/twemoji-desktop-computer.svg` | Desktop Computer |
| `sticker-artwork/stickers/twemoji-diamond-with-a-dot.svg` | Diamond With A Dot |
| `sticker-artwork/stickers/twemoji-dizzy.svg` | Dizzy |
| `sticker-artwork/stickers/twemoji-dodo.svg` | Dodo |
| `sticker-artwork/stickers/twemoji-dog.svg` | Dog |
| `sticker-artwork/stickers/twemoji-dolphin.svg` | Dolphin |
| `sticker-artwork/stickers/twemoji-dotted-six-pointed-star.svg` | Dotted Six-Pointed Star |
| `sticker-artwork/stickers/twemoji-doughnut.svg` | Doughnut |
| `sticker-artwork/stickers/twemoji-dragon.svg` | Dragon |
| `sticker-artwork/stickers/twemoji-droplet.svg` | Droplet |
| `sticker-artwork/stickers/twemoji-drum.svg` | Drum |
| `sticker-artwork/stickers/twemoji-duck.svg` | Duck |
| `sticker-artwork/stickers/twemoji-dvd.svg` | Dvd |
| `sticker-artwork/stickers/twemoji-eagle.svg` | Eagle |
| `sticker-artwork/stickers/twemoji-eggplant.svg` | Eggplant |
| `sticker-artwork/stickers/twemoji-egg.svg` | Egg |
| `sticker-artwork/stickers/twemoji-electric-plug.svg` | Electric Plug |
| `sticker-artwork/stickers/twemoji-elephant.svg` | Elephant |
| `sticker-artwork/stickers/twemoji-enraged-face.svg` | Enraged Face |
| `sticker-artwork/stickers/twemoji-evergreen-tree.svg` | Evergreen Tree |
| `sticker-artwork/stickers/twemoji-ewe.svg` | Ewe |
| `sticker-artwork/stickers/twemoji-expressionless-face.svg` | Expressionless Face |
| `sticker-artwork/stickers/twemoji-eyes.svg` | Eyes |
| `sticker-artwork/stickers/twemoji-eye.svg` | Eye |
| `sticker-artwork/stickers/twemoji-face-blowing-a-kiss.svg` | Face Blowing A Kiss |
| `sticker-artwork/stickers/twemoji-face-holding-back-tears.svg` | Face Holding Back Tears |
| `sticker-artwork/stickers/twemoji-face-savoring-food.svg` | Face Savoring Food |
| `sticker-artwork/stickers/twemoji-face-screaming-in-fear.svg` | Face Screaming In Fear |
| `sticker-artwork/stickers/twemoji-face-with-monocle.svg` | Face With Monocle |
| `sticker-artwork/stickers/twemoji-face-with-open-mouth.svg` | Face With Open Mouth |
| `sticker-artwork/stickers/twemoji-face-without-mouth.svg` | Face Without Mouth |
| `sticker-artwork/stickers/twemoji-face-with-raised-eyebrow.svg` | Face With Raised Eyebrow |
| `sticker-artwork/stickers/twemoji-face-with-rolling-eyes.svg` | Face With Rolling Eyes |
| `sticker-artwork/stickers/twemoji-face-with-tears-of-joy.svg` | Face With Tears Of Joy |
| `sticker-artwork/stickers/twemoji-fallen-leaf.svg` | Fallen Leaf |
| `sticker-artwork/stickers/twemoji-fax-machine.svg` | Fax Machine |
| `sticker-artwork/stickers/twemoji-feather.svg` | Feather |
| `sticker-artwork/stickers/twemoji-field-hockey.svg` | Field Hockey |
| `sticker-artwork/stickers/twemoji-film-frames.svg` | Film Frames |
| `sticker-artwork/stickers/twemoji-firecracker.svg` | Firecracker |
| `sticker-artwork/stickers/twemoji-fire.svg` | Fire |
| `sticker-artwork/stickers/twemoji-fireworks.svg` | Fireworks |
| `sticker-artwork/stickers/twemoji-first-quarter-moon-face.svg` | First Quarter Moon Face |
| `sticker-artwork/stickers/twemoji-fish.svg` | Fish |
| `sticker-artwork/stickers/twemoji-flamingo.svg` | Flamingo |
| `sticker-artwork/stickers/twemoji-flashlight.svg` | Flashlight |
| `sticker-artwork/stickers/twemoji-flexed-biceps.svg` | Flexed Biceps |
| `sticker-artwork/stickers/twemoji-floppy-disk.svg` | Floppy Disk |
| `sticker-artwork/stickers/twemoji-flower-playing-cards.svg` | Flower Playing Cards |
| `sticker-artwork/stickers/twemoji-flushed-face.svg` | Flushed Face |
| `sticker-artwork/stickers/twemoji-flying-disc.svg` | Flying Disc |
| `sticker-artwork/stickers/twemoji-flying-saucer.svg` | Flying Saucer |
| `sticker-artwork/stickers/twemoji-fog.svg` | Fog |
| `sticker-artwork/stickers/twemoji-folded-hands.svg` | Folded Hands |
| `sticker-artwork/stickers/twemoji-fork-and-knife.svg` | Fork And Knife |
| `sticker-artwork/stickers/twemoji-four-leaf-clover.svg` | Four Leaf Clover |
| `sticker-artwork/stickers/twemoji-fox.svg` | Fox |
| `sticker-artwork/stickers/twemoji-frog.svg` | Frog |
| `sticker-artwork/stickers/twemoji-game-die.svg` | Game Die |
| `sticker-artwork/stickers/twemoji-garlic.svg` | Garlic |
| `sticker-artwork/stickers/twemoji-gem-stone.svg` | Gem Stone |
| `sticker-artwork/stickers/twemoji-glass-of-milk.svg` | Glass Of Milk |
| `sticker-artwork/stickers/twemoji-glowing-star.svg` | Glowing Star |
| `sticker-artwork/stickers/twemoji-gorilla.svg` | Gorilla |
| `sticker-artwork/stickers/twemoji-graduation-cap.svg` | Graduation Cap |
| `sticker-artwork/stickers/twemoji-grapes.svg` | Grapes |
| `sticker-artwork/stickers/twemoji-green-book.svg` | Green Book |
| `sticker-artwork/stickers/twemoji-green-heart.svg` | Green Heart |
| `sticker-artwork/stickers/twemoji-grey-heart.svg` | Grey Heart |
| `sticker-artwork/stickers/twemoji-grimacing-face.svg` | Grimacing Face |
| `sticker-artwork/stickers/twemoji-grinning-face.svg` | Grinning Face |
| `sticker-artwork/stickers/twemoji-grinning-face-with-big-eyes.svg` | Grinning Face With Big Eyes |
| `sticker-artwork/stickers/twemoji-grinning-face-with-smiling-eyes.svg` | Grinning Face With Smiling Eyes |
| `sticker-artwork/stickers/twemoji-grinning-squinting-face.svg` | Grinning Squinting Face |
| `sticker-artwork/stickers/twemoji-growing-heart.svg` | Growing Heart |
| `sticker-artwork/stickers/twemoji-guitar.svg` | Guitar |
| `sticker-artwork/stickers/twemoji-hamburger.svg` | Hamburger |
| `sticker-artwork/stickers/twemoji-hammer-and-wrench.svg` | Hammer And Wrench |
| `sticker-artwork/stickers/twemoji-hammer.svg` | Hammer |
| `sticker-artwork/stickers/twemoji-handshake.svg` | Handshake |
| `sticker-artwork/stickers/twemoji-hand-with-fingers-splayed.svg` | Hand With Fingers Splayed |
| `sticker-artwork/stickers/twemoji-hatching-chick.svg` | Hatching Chick |
| `sticker-artwork/stickers/twemoji-heart-decoration.svg` | Heart Decoration |
| `sticker-artwork/stickers/twemoji-heart-with-arrow.svg` | Heart With Arrow |
| `sticker-artwork/stickers/twemoji-heart-with-ribbon.svg` | Heart With Ribbon |
| `sticker-artwork/stickers/twemoji-herb.svg` | Herb |
| `sticker-artwork/stickers/twemoji-hibiscus.svg` | Hibiscus |
| `sticker-artwork/stickers/twemoji-high-voltage.svg` | High Voltage |
| `sticker-artwork/stickers/twemoji-hippopotamus.svg` | Hippopotamus |
| `sticker-artwork/stickers/twemoji-honeybee.svg` | Honeybee |
| `sticker-artwork/stickers/twemoji-honey-pot.svg` | Honey Pot |
| `sticker-artwork/stickers/twemoji-horse-face.svg` | Horse Face |
| `sticker-artwork/stickers/twemoji-horse-racing.svg` | Horse Racing |
| `sticker-artwork/stickers/twemoji-horse.svg` | Horse |
| `sticker-artwork/stickers/twemoji-hot-beverage.svg` | Hot Beverage |
| `sticker-artwork/stickers/twemoji-houses.svg` | Houses |
| `sticker-artwork/stickers/twemoji-house.svg` | House |
| `sticker-artwork/stickers/twemoji-ice-cream.svg` | Ice Cream |
| `sticker-artwork/stickers/twemoji-ice.svg` | Ice |
| `sticker-artwork/stickers/twemoji-jack-o-lantern.svg` | Jack-O-Lantern |
| `sticker-artwork/stickers/twemoji-japanese-dolls.svg` | Japanese Dolls |
| `sticker-artwork/stickers/twemoji-joker.svg` | Joker |
| `sticker-artwork/stickers/twemoji-joystick.svg` | Joystick |
| `sticker-artwork/stickers/twemoji-kangaroo.svg` | Kangaroo |
| `sticker-artwork/stickers/twemoji-keyboard.svg` | Keyboard |
| `sticker-artwork/stickers/twemoji-kick-scooter.svg` | Kick Scooter |
| `sticker-artwork/stickers/twemoji-kissing-face.svg` | Kissing Face |
| `sticker-artwork/stickers/twemoji-kiss-mark.svg` | Kiss Mark |
| `sticker-artwork/stickers/twemoji-koala.svg` | Koala |
| `sticker-artwork/stickers/twemoji-lacrosse.svg` | Lacrosse |
| `sticker-artwork/stickers/twemoji-lady-beetle.svg` | Lady Beetle |
| `sticker-artwork/stickers/twemoji-laptop.svg` | Laptop |
| `sticker-artwork/stickers/twemoji-last-quarter-moon-face.svg` | Last Quarter Moon Face |
| `sticker-artwork/stickers/twemoji-leaf-fluttering-in-wind.svg` | Leaf Fluttering In Wind |
| `sticker-artwork/stickers/twemoji-lemon.svg` | Lemon |
| `sticker-artwork/stickers/twemoji-leopard.svg` | Leopard |
| `sticker-artwork/stickers/twemoji-level-slider.svg` | Level Slider |
| `sticker-artwork/stickers/twemoji-light-blue-heart.svg` | Light Blue Heart |
| `sticker-artwork/stickers/twemoji-light-bulb.svg` | Light Bulb |
| `sticker-artwork/stickers/twemoji-lion.svg` | Lion |
| `sticker-artwork/stickers/twemoji-lipstick.svg` | Lipstick |
| `sticker-artwork/stickers/twemoji-lizard.svg` | Lizard |
| `sticker-artwork/stickers/twemoji-llama.svg` | Llama |
| `sticker-artwork/stickers/twemoji-lobster.svg` | Lobster |
| `sticker-artwork/stickers/twemoji-locked-with-pen.svg` | Locked With Pen |
| `sticker-artwork/stickers/twemoji-locomotive.svg` | Locomotive |
| `sticker-artwork/stickers/twemoji-lollipop.svg` | Lollipop |
| `sticker-artwork/stickers/twemoji-lotion-bottle.svg` | Lotion Bottle |
| `sticker-artwork/stickers/twemoji-lotus.svg` | Lotus |
| `sticker-artwork/stickers/twemoji-loudly-crying-face.svg` | Loudly Crying Face |
| `sticker-artwork/stickers/twemoji-love-letter.svg` | Love Letter |
| `sticker-artwork/stickers/twemoji-love-you-gesture.svg` | Love-You Gesture |
| `sticker-artwork/stickers/twemoji-lying-face.svg` | Lying Face |
| `sticker-artwork/stickers/twemoji-magnifying-glass-tilted-left.svg` | Magnifying Glass Tilted Left |
| `sticker-artwork/stickers/twemoji-magnifying-glass-tilted-right.svg` | Magnifying Glass Tilted Right |
| `sticker-artwork/stickers/twemoji-man-s-shoe.svg` | Man’S Shoe |
| `sticker-artwork/stickers/twemoji-manual-wheelchair.svg` | Manual Wheelchair |
| `sticker-artwork/stickers/twemoji-maple-leaf.svg` | Maple Leaf |
| `sticker-artwork/stickers/twemoji-mate.svg` | Mate |
| `sticker-artwork/stickers/twemoji-mechanical-arm.svg` | Mechanical Arm |
| `sticker-artwork/stickers/twemoji-mechanical-leg.svg` | Mechanical Leg |
| `sticker-artwork/stickers/twemoji-melon.svg` | Melon |
| `sticker-artwork/stickers/twemoji-memo.svg` | Memo |
| `sticker-artwork/stickers/twemoji-microbe.svg` | Microbe |
| `sticker-artwork/stickers/twemoji-microscope.svg` | Microscope |
| `sticker-artwork/stickers/twemoji-military-medal.svg` | Military Medal |
| `sticker-artwork/stickers/twemoji-milky-way.svg` | Milky Way |
| `sticker-artwork/stickers/twemoji-moai.svg` | Moai |
| `sticker-artwork/stickers/twemoji-mobile-phone.svg` | Mobile Phone |
| `sticker-artwork/stickers/twemoji-mobile-phone-with-arrow.svg` | Mobile Phone With Arrow |
| `sticker-artwork/stickers/twemoji-monkey-face.svg` | Monkey Face |
| `sticker-artwork/stickers/twemoji-moon-viewing-ceremony.svg` | Moon Viewing Ceremony |
| `sticker-artwork/stickers/twemoji-mosquito.svg` | Mosquito |
| `sticker-artwork/stickers/twemoji-motorized-wheelchair.svg` | Motorized Wheelchair |
| `sticker-artwork/stickers/twemoji-mouse-face.svg` | Mouse Face |
| `sticker-artwork/stickers/twemoji-mouse.svg` | Mouse |
| `sticker-artwork/stickers/twemoji-mushroom.svg` | Mushroom |
| `sticker-artwork/stickers/twemoji-musical-keyboard.svg` | Musical Keyboard |
| `sticker-artwork/stickers/twemoji-musical-notes.svg` | Musical Notes |
| `sticker-artwork/stickers/twemoji-musical-note.svg` | Musical Note |
| `sticker-artwork/stickers/twemoji-musical-score.svg` | Musical Score |
| `sticker-artwork/stickers/twemoji-national-park.svg` | National Park |
| `sticker-artwork/stickers/twemoji-nazar-amulet.svg` | Nazar Amulet |
| `sticker-artwork/stickers/twemoji-nerd-face.svg` | Nerd Face |
| `sticker-artwork/stickers/twemoji-neutral-face.svg` | Neutral Face |
| `sticker-artwork/stickers/twemoji-newspaper.svg` | Newspaper |
| `sticker-artwork/stickers/twemoji-night-with-stars.svg` | Night With Stars |
| `sticker-artwork/stickers/twemoji-no-mobile-phones.svg` | No Mobile Phones |
| `sticker-artwork/stickers/twemoji-octopus.svg` | Octopus |
| `sticker-artwork/stickers/twemoji-ok-hand.svg` | OK Hand |
| `sticker-artwork/stickers/twemoji-old-key.svg` | Old Key |
| `sticker-artwork/stickers/twemoji-oncoming-fist.svg` | Oncoming Fist |
| `sticker-artwork/stickers/twemoji-onion.svg` | Onion |
| `sticker-artwork/stickers/twemoji-open-book.svg` | Open Book |
| `sticker-artwork/stickers/twemoji-open-hands.svg` | Open Hands |
| `sticker-artwork/stickers/twemoji-open-mailbox-with-lowered-flag.svg` | Open Mailbox With Lowered Flag |
| `sticker-artwork/stickers/twemoji-open-mailbox-with-raised-flag.svg` | Open Mailbox With Raised Flag |
| `sticker-artwork/stickers/twemoji-orange-book.svg` | Orange Book |
| `sticker-artwork/stickers/twemoji-orange-heart.svg` | Orange Heart |
| `sticker-artwork/stickers/twemoji-orangutan.svg` | Orangutan |
| `sticker-artwork/stickers/twemoji-owl.svg` | Owl |
| `sticker-artwork/stickers/twemoji-ox.svg` | Ox |
| `sticker-artwork/stickers/twemoji-package.svg` | Package |
| `sticker-artwork/stickers/twemoji-palm-tree.svg` | Palm Tree |
| `sticker-artwork/stickers/twemoji-pancakes.svg` | Pancakes |
| `sticker-artwork/stickers/twemoji-panda.svg` | Panda |
| `sticker-artwork/stickers/twemoji-paperclip.svg` | Paperclip |
| `sticker-artwork/stickers/twemoji-parrot.svg` | Parrot |
| `sticker-artwork/stickers/twemoji-partying-face.svg` | Partying Face |
| `sticker-artwork/stickers/twemoji-party-popper.svg` | Party Popper |
| `sticker-artwork/stickers/twemoji-passenger-ship.svg` | Passenger Ship |
| `sticker-artwork/stickers/twemoji-peach.svg` | Peach |
| `sticker-artwork/stickers/twemoji-peacock.svg` | Peacock |
| `sticker-artwork/stickers/twemoji-pear.svg` | Pear |
| `sticker-artwork/stickers/twemoji-penguin.svg` | Penguin |
| `sticker-artwork/stickers/twemoji-pensive-face.svg` | Pensive Face |
| `sticker-artwork/stickers/twemoji-performing-arts.svg` | Performing Arts |
| `sticker-artwork/stickers/twemoji-person-bowing.svg` | Person Bowing |
| `sticker-artwork/stickers/twemoji-person-golfing.svg` | Person Golfing |
| `sticker-artwork/stickers/twemoji-person-lifting-weights.svg` | Person Lifting Weights |
| `sticker-artwork/stickers/twemoji-person-raising-hand.svg` | Person Raising Hand |
| `sticker-artwork/stickers/twemoji-person-rowing-boat.svg` | Person Rowing Boat |
| `sticker-artwork/stickers/twemoji-person-running.svg` | Person Running |
| `sticker-artwork/stickers/twemoji-person-surfing.svg` | Person Surfing |
| `sticker-artwork/stickers/twemoji-pig-face.svg` | Pig Face |
| `sticker-artwork/stickers/twemoji-pig-nose.svg` | Pig Nose |
| `sticker-artwork/stickers/twemoji-pig.svg` | Pig |
| `sticker-artwork/stickers/twemoji-pinched-fingers.svg` | Pinched Fingers |
| `sticker-artwork/stickers/twemoji-pinching-hand.svg` | Pinching Hand |
| `sticker-artwork/stickers/twemoji-pine-decoration.svg` | Pine Decoration |
| `sticker-artwork/stickers/twemoji-pink-heart.svg` | Pink Heart |
| `sticker-artwork/stickers/twemoji-pizza.svg` | Pizza |
| `sticker-artwork/stickers/twemoji-pleading-face.svg` | Pleading Face |
| `sticker-artwork/stickers/twemoji-poodle.svg` | Poodle |
| `sticker-artwork/stickers/twemoji-popcorn.svg` | Popcorn |
| `sticker-artwork/stickers/twemoji-postal-horn.svg` | Postal Horn |
| `sticker-artwork/stickers/twemoji-postbox.svg` | Postbox |
| `sticker-artwork/stickers/twemoji-potable-water.svg` | Potable Water |
| `sticker-artwork/stickers/twemoji-prayer-beads.svg` | Prayer Beads |
| `sticker-artwork/stickers/twemoji-printer.svg` | Printer |
| `sticker-artwork/stickers/twemoji-purple-heart.svg` | Purple Heart |
| `sticker-artwork/stickers/twemoji-pushpin.svg` | Pushpin |
| `sticker-artwork/stickers/twemoji-puzzle-piece.svg` | Puzzle Piece |
| `sticker-artwork/stickers/twemoji-rabbit-face.svg` | Rabbit Face |
| `sticker-artwork/stickers/twemoji-raccoon.svg` | Raccoon |
| `sticker-artwork/stickers/twemoji-rainbow.svg` | Rainbow |
| `sticker-artwork/stickers/twemoji-raised-back-of-hand.svg` | Raised Back Of Hand |
| `sticker-artwork/stickers/twemoji-raising-hands.svg` | Raising Hands |
| `sticker-artwork/stickers/twemoji-rat.svg` | Rat |
| `sticker-artwork/stickers/twemoji-red-apple.svg` | Red Apple |
| `sticker-artwork/stickers/twemoji-relieved-face.svg` | Relieved Face |
| `sticker-artwork/stickers/twemoji-reminder-ribbon.svg` | Reminder Ribbon |
| `sticker-artwork/stickers/twemoji-revolving-hearts.svg` | Revolving Hearts |
| `sticker-artwork/stickers/twemoji-ribbon.svg` | Ribbon |
| `sticker-artwork/stickers/twemoji-ring.svg` | Ring |
| `sticker-artwork/stickers/twemoji-rocket.svg` | Rocket |
| `sticker-artwork/stickers/twemoji-rolling-on-the-floor-laughing.svg` | Rolling On The Floor Laughing |
| `sticker-artwork/stickers/twemoji-rose.svg` | Rose |
| `sticker-artwork/stickers/twemoji-rosette.svg` | Rosette |
| `sticker-artwork/stickers/twemoji-round-pushpin.svg` | Round Pushpin |
| `sticker-artwork/stickers/twemoji-rugby-football.svg` | Rugby Football |
| `sticker-artwork/stickers/twemoji-sake.svg` | Sake |
| `sticker-artwork/stickers/twemoji-salt.svg` | Salt |
| `sticker-artwork/stickers/twemoji-satellite-antenna.svg` | Satellite Antenna |
| `sticker-artwork/stickers/twemoji-satellite.svg` | Satellite |
| `sticker-artwork/stickers/twemoji-sauropod.svg` | Sauropod |
| `sticker-artwork/stickers/twemoji-saxophone.svg` | Saxophone |
| `sticker-artwork/stickers/twemoji-seal.svg` | Seal |
| `sticker-artwork/stickers/twemoji-seedling.svg` | Seedling |
| `sticker-artwork/stickers/twemoji-shark.svg` | Shark |
| `sticker-artwork/stickers/twemoji-shaved-ice.svg` | Shaved Ice |
| `sticker-artwork/stickers/twemoji-sheaf-of-rice.svg` | Sheaf Of Rice |
| `sticker-artwork/stickers/twemoji-shield.svg` | Shield |
| `sticker-artwork/stickers/twemoji-ship.svg` | Ship |
| `sticker-artwork/stickers/twemoji-shortcake.svg` | Shortcake |
| `sticker-artwork/stickers/twemoji-shrimp.svg` | Shrimp |
| `sticker-artwork/stickers/twemoji-shushing-face.svg` | Shushing Face |
| `sticker-artwork/stickers/twemoji-sign-of-the-horns.svg` | Sign Of The Horns |
| `sticker-artwork/stickers/twemoji-skull.svg` | Skull |
| `sticker-artwork/stickers/twemoji-skunk.svg` | Skunk |
| `sticker-artwork/stickers/twemoji-slightly-smiling-face.svg` | Slightly Smiling Face |
| `sticker-artwork/stickers/twemoji-slot-machine.svg` | Slot Machine |
| `sticker-artwork/stickers/twemoji-smiling-face-with-heart-eyes.svg` | Smiling Face With Heart-Eyes |
| `sticker-artwork/stickers/twemoji-smiling-face-with-hearts.svg` | Smiling Face With Hearts |
| `sticker-artwork/stickers/twemoji-smiling-face-with-horns.svg` | Smiling Face With Horns |
| `sticker-artwork/stickers/twemoji-smiling-face-with-open-hands.svg` | Smiling Face With Open Hands |
| `sticker-artwork/stickers/twemoji-smiling-face-with-smiling-eyes.svg` | Smiling Face With Smiling Eyes |
| `sticker-artwork/stickers/twemoji-smiling-face-with-sunglasses.svg` | Smiling Face With Sunglasses |
| `sticker-artwork/stickers/twemoji-smirking-face.svg` | Smirking Face |
| `sticker-artwork/stickers/twemoji-snail.svg` | Snail |
| `sticker-artwork/stickers/twemoji-snowboarder.svg` | Snowboarder |
| `sticker-artwork/stickers/twemoji-snow-capped-mountain.svg` | Snow-Capped Mountain |
| `sticker-artwork/stickers/twemoji-snowflake.svg` | Snowflake |
| `sticker-artwork/stickers/twemoji-softball.svg` | Softball |
| `sticker-artwork/stickers/twemoji-soft-ice-cream.svg` | Soft Ice Cream |
| `sticker-artwork/stickers/twemoji-spaghetti.svg` | Spaghetti |
| `sticker-artwork/stickers/twemoji-sparkler.svg` | Sparkler |
| `sticker-artwork/stickers/twemoji-sparkles.svg` | Sparkles |
| `sticker-artwork/stickers/twemoji-sparkling-heart.svg` | Sparkling Heart |
| `sticker-artwork/stickers/twemoji-speedboat.svg` | Speedboat |
| `sticker-artwork/stickers/twemoji-spiral-shell.svg` | Spiral Shell |
| `sticker-artwork/stickers/twemoji-sports-medal.svg` | Sports Medal |
| `sticker-artwork/stickers/twemoji-sport-utility-vehicle.svg` | Sport Utility Vehicle |
| `sticker-artwork/stickers/twemoji-spouting-whale.svg` | Spouting Whale |
| `sticker-artwork/stickers/twemoji-squid.svg` | Squid |
| `sticker-artwork/stickers/twemoji-star-struck.svg` | Star-Struck |
| `sticker-artwork/stickers/twemoji-star.svg` | Star |
| `sticker-artwork/stickers/twemoji-steaming-bowl.svg` | Steaming Bowl |
| `sticker-artwork/stickers/twemoji-straight-ruler.svg` | Straight Ruler |
| `sticker-artwork/stickers/twemoji-strawberry.svg` | Strawberry |
| `sticker-artwork/stickers/twemoji-studio-microphone.svg` | Studio Microphone |
| `sticker-artwork/stickers/twemoji-sun-behind-rain-cloud.svg` | Sun Behind Rain Cloud |
| `sticker-artwork/stickers/twemoji-sun-behind-small-cloud.svg` | Sun Behind Small Cloud |
| `sticker-artwork/stickers/twemoji-sunflower.svg` | Sunflower |
| `sticker-artwork/stickers/twemoji-sun.svg` | Sun |
| `sticker-artwork/stickers/twemoji-sun-with-face.svg` | Sun With Face |
| `sticker-artwork/stickers/twemoji-sushi.svg` | Sushi |
| `sticker-artwork/stickers/twemoji-swan.svg` | Swan |
| `sticker-artwork/stickers/twemoji-sweat-droplets.svg` | Sweat Droplets |
| `sticker-artwork/stickers/twemoji-taco.svg` | Taco |
| `sticker-artwork/stickers/twemoji-tanabata-tree.svg` | Tanabata Tree |
| `sticker-artwork/stickers/twemoji-tangerine.svg` | Tangerine |
| `sticker-artwork/stickers/twemoji-taxi.svg` | Taxi |
| `sticker-artwork/stickers/twemoji-teacup-without-handle.svg` | Teacup Without Handle |
| `sticker-artwork/stickers/twemoji-telescope.svg` | Telescope |
| `sticker-artwork/stickers/twemoji-television.svg` | Television |
| `sticker-artwork/stickers/twemoji-tennis.svg` | Tennis |
| `sticker-artwork/stickers/twemoji-thinking-face.svg` | Thinking Face |
| `sticker-artwork/stickers/twemoji-thumbs-down.svg` | Thumbs Down |
| `sticker-artwork/stickers/twemoji-thumbs-up.svg` | Thumbs Up |
| `sticker-artwork/stickers/twemoji-ticket.svg` | Ticket |
| `sticker-artwork/stickers/twemoji-tiger-face.svg` | Tiger Face |
| `sticker-artwork/stickers/twemoji-tiger.svg` | Tiger |
| `sticker-artwork/stickers/twemoji-tokyo-tower.svg` | Tokyo Tower |
| `sticker-artwork/stickers/twemoji-tomato.svg` | Tomato |
| `sticker-artwork/stickers/twemoji-tongue.svg` | Tongue |
| `sticker-artwork/stickers/twemoji-tornado.svg` | Tornado |
| `sticker-artwork/stickers/twemoji-tram-car.svg` | Tram Car |
| `sticker-artwork/stickers/twemoji-t-rex.svg` | T-Rex |
| `sticker-artwork/stickers/twemoji-trophy.svg` | Trophy |
| `sticker-artwork/stickers/twemoji-tropical-fish.svg` | Tropical Fish |
| `sticker-artwork/stickers/twemoji-trumpet.svg` | Trumpet |
| `sticker-artwork/stickers/twemoji-tulip.svg` | Tulip |
| `sticker-artwork/stickers/twemoji-two-hearts.svg` | Two Hearts |
| `sticker-artwork/stickers/twemoji-unamused-face.svg` | Unamused Face |
| `sticker-artwork/stickers/twemoji-unicorn.svg` | Unicorn |
| `sticker-artwork/stickers/twemoji-upside-down-face.svg` | Upside-Down Face |
| `sticker-artwork/stickers/twemoji-vibration-mode.svg` | Vibration Mode |
| `sticker-artwork/stickers/twemoji-video-camera.svg` | Video Camera |
| `sticker-artwork/stickers/twemoji-videocassette.svg` | Videocassette |
| `sticker-artwork/stickers/twemoji-video-game.svg` | Video Game |
| `sticker-artwork/stickers/twemoji-volcano.svg` | Volcano |
| `sticker-artwork/stickers/twemoji-vulcan-salute.svg` | Vulcan Salute |
| `sticker-artwork/stickers/twemoji-waffle.svg` | Waffle |
| `sticker-artwork/stickers/twemoji-watermelon.svg` | Watermelon |
| `sticker-artwork/stickers/twemoji-water-wave.svg` | Water Wave |
| `sticker-artwork/stickers/twemoji-waving-hand.svg` | Waving Hand |
| `sticker-artwork/stickers/twemoji-wedding.svg` | Wedding |
| `sticker-artwork/stickers/twemoji-whale.svg` | Whale |
| `sticker-artwork/stickers/twemoji-white-cane.svg` | White Cane |
| `sticker-artwork/stickers/twemoji-white-flower.svg` | White Flower |
| `sticker-artwork/stickers/twemoji-white-heart.svg` | White Heart |
| `sticker-artwork/stickers/twemoji-wilted-flower.svg` | Wilted Flower |
| `sticker-artwork/stickers/twemoji-wind-chime.svg` | Wind Chime |
| `sticker-artwork/stickers/twemoji-wind-face.svg` | Wind Face |
| `sticker-artwork/stickers/twemoji-wine-glass.svg` | Wine Glass |
| `sticker-artwork/stickers/twemoji-winking-face.svg` | Winking Face |
| `sticker-artwork/stickers/twemoji-woman-s-hat.svg` | Woman’S Hat |
| `sticker-artwork/stickers/twemoji-world-map.svg` | World Map |
| `sticker-artwork/stickers/twemoji-wrapped-gift.svg` | Wrapped Gift |
| `sticker-artwork/stickers/twemoji-wrench.svg` | Wrench |
| `sticker-artwork/stickers/twemoji-yawning-face.svg` | Yawning Face |
| `sticker-artwork/stickers/twemoji-yellow-heart.svg` | Yellow Heart |
| `sticker-artwork/stickers/twemoji-zany-face.svg` | Zany Face |
| `sticker-artwork/stickers/twemoji-zipper-mouth-face.svg` | Zipper-Mouth Face |
| `sticker-artwork/stickers/twemoji-zzz.svg` | ZZZ |

The artwork in this repository that is *not* listed above is original work
generated by `scripts/generate_sticker_collection.py`.
