<!-- 文字稿：以剪映导出的字幕（视频里实际说的）为准，口播稿补标点、核对写法，tools/transcript.py 出草稿后人工通读。
     每段开头的 [分:秒] 是这段在视频里开始的时间，视频页按它把段落分进各章节。 -->

[0:00] 你在Codex里打了一句hello，然后gpt-5.5回了一句“Hello. What would you like to work on?”一个词进去，一句话出来。你有没有想过，到底烧了多少个token呢？答案是15,000多个。今天我们就把Codex背后的请求拆开，来看看这1万多个token背后到底是什么。

[0:16] 我用的抓包工具叫做claude-tap，也是我们Claude Code系列视频的老朋友了，它可以抓取Codex和后端的交互，并且生成一个清晰的HTML来可视化这些请求，便于我们研究和学习Codex的上下文工程。我第一次发现这个工具的时候，GitHub上才不到100个星，而且仅仅只支持Claude Code和Codex，而现在已经壮大到支持几十种Coding Agent了，而且标星数也翻了20倍，高达2000了。

[0:40] 更加厉害的是，开发者基于claude-tap的能力，搭建了phistory.cc这个工具。如果你研究过Claude Code系统提示词，那你一定知道cchistory这个网站，它是Pi Agent开发者Mario Zechner搭建的追踪Claude Code不同版本提示词的工具，它能直接对比每个版本具体改了哪里。但是很可惜，到了Claude Code的2.1.112版本之后就不更新了，但是phistory完美地解决了这个问题，不仅一直保持更新，而且在Claude Code之外还支持了目前主流的比如说Codex、Hermes Agent、OpenClaw、opencode、Pi这些Coding Agent，你都可以清楚地看到这些agent的系统提示词长什么样，绝对是Harness Engineering的研究利器。

[1:18] 我们先来看一看claude-tap的抓包结果。请求里最顶层的是instructions系统提示词。它是Codex的基础行为规则：你是谁、该怎么和用户沟通、做任务怎么推进、改代码怎么改、做完以后怎么汇报。对应到Claude Code里就是system数组。

[1:35] 然后是input数组，有两类消息，一类的role是developer，另一类的role是user。我们先来看role是developer的这些，也是系统提示词的一部分。最开始的这个叫<permission instructions>标签，大家如果对Claude Code提示词有印象的话，会记得有个系统提示词标签叫做<system-reminder>，其实是类似的。权限指令这一段，它是告诉大模型现在是在sandbox沙箱里工作，那么什么文件能读、什么能改，网页能不能访问，要动别的东西要怎么申请权限。接下来的是这个collaboration_mode协作模式，这一段规定模式只有Default和Plan两种，默认是在Default的。然后继续往后的话，是在skills instructions标签里面，把每个可用的skill的名字、描述、来源位置全列出来了，模型就靠这份清单知道有哪些skill能用。最后的话是这个plugins instructions插件，它是skills、MCP还有Apps打包成的本地集合，清单里带前缀的skill就是从这里来的。

[2:43] 继续看role是user的消息。先是一段这个AGENTS.md的文件内容，其实类似于CLAUDE.md。然后的话是这个environment context环境上下文，比如说当前工作目录、shell、日期、时区、文件系统的权限。最后才是你的输入的这个hello。所以熟悉Claude Code的同学应该也反应过来了，其实整个input的数组对应的就是Claude Code里面这个messages用户上下文对吧，其实弄明白一个Agent以后就会发现，其实大部分的Agent设计思路都是相似的。

[3:17] 接下来我们看一看tools数组，也就是模型生成回复时能够调用的工具。如果你用过Claude Code，你会发现这16个工具里面很多都能对上号，只是名字都不一样：比如说shell_command就是Bash工具，然后request_user_input对应向你提问的AskUserQuestion，然后apply_patch对应改文件的Edit和Write，还有这个view_image就对应的是读图的这个Read工具。不过相对于Claude Code，Codex暴露给模型的工具一共就16个，相对于Claude Code最多时超过30个工具，精简了很多。

[3:52] OK，我们简单总结一下，整个请求最主要的三个部分：instructions是系统提示词的文本；然后是input数组，里面装着role等于developer运行时注入的系统提示词，还有role等于user的项目上下文，整个对话的所有记录也都会放在input数组的这个部分里面；再往下是tools数组，也就是模型能调用的工具定义。这三块，就是真正占满Codex上下文的主体。

[4:18] 请求体后面还有几个比较重要的参数。第一个是reasoning里面的effort，这里是high，管的是模型这轮花多大的力气推理，跟Claude Code那期讲的effort是一个意思，high就是最高的推理档位。第二个是store等于false，这个意思就是别把对话的状态留存在OpenAI的服务器端。上期视频里我介绍过，我把Codex的连接方式从WebSocket更改成了HTTPS，所以每个请求Codex的客户端都会维护整个对话记录发给后端的API，不需要服务器端维护状态了；如果我把连接方式更改成了WebSocket的，那么这里的store参数就会变成true。然后最后一个是这个prompt_cache_key，这个是OpenAI的提示词缓存引入的一个特有机制，我们会在之后的视频里来详细介绍这个参数。

[5:09] 看完请求，我们再看响应。先看output数组，装的就是模型这轮真正产出的内容。最普通的情况，就是一条assistant的message，比如说我们刚才看到的回复“Hello. What would you like to work on?”但是output不一定永远都是纯文本，如果模型决定调工具，那么这里也会出现这个function call或者别的什么工具调用项。我们再往下看这个usage，这里input_tokens = 14694，然后output_tokens = 14，然后加一起总的total_tokens = 14708。其中这个cached_tokens = 2432。我们发现这里有一个有意思的事情，就是和Claude Code相比，Codex里没有cache write的统计，因为OpenAI的计费标准里没有cache write。

[5:55] 我们来看看Anthropic和OpenAI对模型收费的定价标准，以Opus 4.8和gpt-5.5来对比。Opus的每百万token输入是5美元，缓存读取是0.5美元，是输入的1/10（接下来token单位都是每百万），然后一小时缓存的写入是10美元，最后输出是25美元。那gpt-5.5这边的话呢，我们会发现它的收费居然是根据当前上下文的大小来区分的。如果当前上下文的长度小于27万token的时候，那么输入和缓存读都和Opus 4.8是一样的，但是gpt-5.5并不对缓存写入收费，取而代之的是每百万token的输出是30美金。如果上下文超过了27万，那么输入和缓存读价格直接翻倍，然后输出也增加到恐怖的45美金了。所以我们看到，虽然OpenAI并不单独对缓存写入收费了，但是其实这部分缓存的写入成本应该是被平摊到了明显更贵的输出价格里了。

[6:57] 为什么两家的定价会有这样的区别呢？我个人感觉是Claude Code像是把prompt cache封装成了一个面向开发者的产品，它允许用户自己控制提示词缓存的行为，比如说自行决定在输入的哪个位置来放置cache_control的标签。但是Codex并没有类似的灵活性，prompt cache是自动生效的，机制对开发者是无感的，你只要相信OpenAI的cache算法，然后按照结果付费就行了。这个区别感觉是源于产品定位的差异，Claude Code更像是一个to B的产品，给予用户更多的选择权，可以基于自己适用的场景来优化，而Codex更像是to C产品，定价模型更简单、容易理解，上手的门槛也更低，把缓存优化这样的难题交给OpenAI自己来做。
