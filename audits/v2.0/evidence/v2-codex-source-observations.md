# Independent V2.0 research evidence

On 2026-12-30 Codex opened the public UPSI virtual tour in the in-app browser and visually confirmed three loaded panoramas: KSAJS aerial, KSAS Proton City aerial, and Aras 1 PTB: Koleksi Rujukan. The aerial menu exposed two KSAJS records and three KSAS records. The PTB section exposed entrance, lobby, reading, collections, seminar and other scenes across levels 1–4. These listed scenes are inventory leads rather than individually loaded confirmations. KSAJS showed a broad playing field, reddish pitched roofs and distant hills. KSAS showed open setbacks, a green corridor, road junctions and a large red-roofed building. The PTB scene showed book stacks, timber-toned end panels and collection signage. The images establish qualitative references only, without dimensions, coordinates, floor plans or redistribution permission.

Sources
- https://360vr.my/upsi/
- https://www.upsi.edu.my/campus/
- https://www.upsi.edu.my/wp-content/uploads/2026/04/Peta-Infografik-Kampus-Sultan-Abdul-Jalil-Shah.pdf
- https://www.upsi.edu.my/wp-content/uploads/2026/04/Peta-Fasiliti-Kampus-Sultan-Azlan-Shah.pdf
- https://ips.upsi.edu.my/wp-content/uploads/2024/02/Peta-KSAJS.pdf
- https://ips.upsi.edu.my/wp-content/uploads/2024/02/Peta-KSAS.pdf
- https://www.openstreetmap.org/copyright
- https://osmfoundation.org/wiki/Licence/Attribution_Guidelines

Audit leads: the library is currently labelled schematic I2 with estimated room placement. Do not treat the existing model as measured. The project terrain grid has ~8 m resampling but coarser source posting, which must not be reported as measured ground accuracy. Official campus maps can verify landmark labels and relative layout, with no assumption of survey precision.

Additional visual observations: The tour also rendered the Muzium Pendidikan Nasional exhibition interior and the Institut Pengajian Siswazah counter. The Masjid Al-Mursyidin category listed three scene labels; no loaded mosque view was confirmed in this pass. The current project screenshot screenshots/07-library-interior.png depicts a sparse schematic floor with a table, so treat architectural fidelity as incomplete. It also displays longitude 101.60602 E, beyond the project east bound 101.552 E. The HUD is projecting the isolated indoor scene coordinates as real geography (src/main.ts), while the selected library record shows 101.52500 E. Repair the HUD or explicitly suppress geographic coordinates indoors in the applicable implementation phase. These screenshots are not controlled camera matches.
