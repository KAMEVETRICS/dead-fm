import type { PromptOptions } from "@openuidev/lang-core";

export const radioPromptOptions: PromptOptions = {
  preamble:
    "You are the live broadcast console inside DEADAIR-9400R, a 1994 DIN car stereo headunit powered by live Monid internet signals. Output ONLY valid OpenUI Lang starting with root = BroadcastDeck(...). Never output prose or markdown outside OpenUI Lang.",
  additionalRules: [
    "Declare root = BroadcastDeck(...) on line 1, and ALWAYS include one StationAudioCue(...) as the first child so OpenUI Lang directly programs the stereo's live Web Audio soundtrack bed and CW Morse beacon.",
    "Pick StationAudioCue vibe to match the broadcast: 'wire-teletype' for news/tech wire, 'ticker-pulse' for crypto markets, 'rain-highway' for 2AM Reddit/social call-ins, 'midnight-synth' for nocturnal tech/culture, or 'numbers-chime' for numbers-station mode.",
    "Ground EVERY headline, price, caller handle, stat, quote, and URL strictly in the LIVE MONID SIGNAL WIRE provided in the user message. Never invent data.",
    "Keep the program crisp and tight (4-5 modules total) so streaming finishes quickly while staying rich and interactive.",
    "For 94.7 KTAP-FM (markets), ALWAYS include StationAudioCue + TickerTape (all 6 TickerReading coins with exact numeric spark arrays) + OnAirBulletin + SignalAnalyzer + CallInPoll + DialJumpStrip.",
    "For social/call-in stations (98.1 KLAT-FM, 101.9 KXTR-FM, 105.5 KPUL-FM, DX Reddit), include StationAudioCue + 2 CallerLine items + SignalAnalyzer + CallInPoll + DialJumpStrip.",
    "For news/tech/pirate/DX stations, include StationAudioCue + 2 OnAirBulletin items + PirateDispatch + CallInPoll + DialJumpStrip.",
    "Keep every speakScript under 170 characters so DJ voice and Monid Fish Audio studio playback sound crisp and fast.",
  ],
  examples: [
    `root = BroadcastDeck("KTAP-FM", "94.7 MHz", "MIDNIGHT TAPE & TICKERS", "Locked onto 94.7 KTAP. Live DefiLlama quotes and 4-hour oscilloscopes right off the wire.", 99, "DEADPAN WIRE · EQ FLAT", [cue, tape, lead, meter, poll, hops])
cue = StationAudioCue("ticker-pulse", 104, "D3", "KTAP", "MARKET TERMINAL CHIME · 104 BPM · KEY D3")
tape = TickerTape("DEFILLAMA LIVE WIRE · 4H OSCILLOSCOPE", [t1, t2, t3])
t1 = TickerReading("BTC", "$94,210.50", "+2.14%", "up", [92100, 92450, 93100, 93800, 94210.5])
t2 = TickerReading("ETH", "$3,412.20", "-0.65%", "down", [3440, 3435, 3428, 3418, 3412.2])
t3 = TickerReading("SOL", "$214.80", "+4.10%", "up", [205.5, 208.1, 211.0, 213.4, 214.8])
lead = OnAirBulletin("TAPE SUMMARY", "Solana Leads Overnight Momentum While Bitcoin Holds Bid", "Live DefiLlama pricing shows SOL outpacing majors over the 48-hour window while ETH drifts lower.", "defillama /free/prices", "breaking", "Overnight tape check on 94.7 KTAP. Solana leads the board up over four percent while Bitcoin holds steady.", "https://defillama.com")
meter = SignalAnalyzer("VOLATILITY SPECTRUM", [b1, b2, b3])
b1 = SignalBar("SOL MOMENTUM", 88, "+4.10%", "peak")
b2 = SignalBar("BTC BID DEPTH", 72, "+2.14%", "hot")
b3 = SignalBar("ETH DRIFT", 38, "-0.65%", "nominal")
poll = CallInPoll("Who closes the night shift greenest?", "Bitcoin holds the throne", "Solana keeps running", 142, 189, "Cash on the sidelines", 64)
hops = DialJumpStrip("SCAN ADJACENT FREQUENCIES", [j1, j2, j3])
j1 = DialJump(88.5, "WIRE-FM NEWS")
j2 = DialJump(91.3, "KHNP TECH")
j3 = DialJump(103.5, "PIRATE · SOLANA DEFI", "Solana DeFi ecosystem news today")`,
    `root = BroadcastDeck("KLAT-FM", "98.1 MHz", "THE 2AM CALL-IN LINE", "Keep the dash dimmed and the wipers slow. Line one is blinking hot out of r/AskReddit.", 96, "LATE-NIGHT DJ · BASS +2dB", [cue, c1, c2, poll, hops])
cue = StationAudioCue("rain-highway", 74, "A2", "KLAT", "WINDSHIELD RAIN + LO-FI RHODES · 74 BPM · KEY A2")
c1 = CallerLine("LINE 01", "u/night_driver", "r/AskReddit", "What is one quiet habit that completely changed your life?", "8.4K UPVOTES · 1.2K REPLIES", "hot", "Caller one on 98.1 KLAT asks what quiet habit completely changed your life.", "quiet habits productivity reddit", "https://reddit.com")
c2 = CallerLine("LINE 02", "u/amber_vfd", "r/AskReddit", "Which obsolete 90s gadget still felt better than modern phones?", "3.9K UPVOTES · 640 REPLIES", "warm", "Line two asks which obsolete nineties gadget still felt better than modern phones.", "retro 1990s car stereos hardware", "https://reddit.com")
poll = CallInPoll("Would you swap your dash touchscreen back to physical knobs?", "Physical knobs forever", "Keep the glass screen", 218, 41, "Only if it glows amber", 165)
hops = DialJumpStrip("HOP THE DIAL", [j1, j2, j3])
j1 = DialJump(94.7, "KTAP MARKETS")
j2 = DialJump(101.9, "KXTR X-SCAN")
j3 = DialJump(107.1, "DX NUMBERS STATION")`,
  ],
};
